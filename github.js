// Minimal GitHub client: read files at a commit, and write several files in ONE commit.
// The write fails (instead of overwriting) if the branch moved since we read it.
const GH = {
  api: "https://api.github.com",   // tests point this at a mock server
  repo: "", branch: "main", token: "",

  async req(method, path, body) {
    const r = await fetch(this.api + path, {
      method,
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + this.token,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (!r.ok) {
      let msg = "";
      try { msg = (await r.json()).message || ""; } catch (_) {}
      const e = new Error(`GitHub ${r.status}${msg ? "：" + msg : ""}`); e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r.json();
  },

  // Latest commit sha of the branch.
  async head() {
    const ref = await this.req("GET", `/repos/${this.repo}/git/ref/heads/${encodeURIComponent(this.branch)}`);
    return ref.object.sha;
  },

  // Text file at a commit (via its blob, so files up to 100 MB work).
  async readText(path, commit) {
    const f = await this.req("GET", `/repos/${this.repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${commit}`);
    if (f.content && f.encoding === "base64") return b64ToText(f.content);
    const blob = await this.req("GET", `/repos/${this.repo}/git/blobs/${f.sha}`);
    return b64ToText(blob.content);
  },
  async readJSON(path, commit) { return JSON.parse(await this.readText(path, commit)); },

  // files: [{ path, text } | { path, base64 } | { path, delete: true }]
  async commit(baseCommit, files, message) {
    const base = await this.req("GET", `/repos/${this.repo}/git/commits/${baseCommit}`);
    const tree = [];
    for (const f of files) {
      if (f.delete) { tree.push({ path: f.path, mode: "100644", type: "blob", sha: null }); continue; }
      const b = await this.req("POST", `/repos/${this.repo}/git/blobs`,
        f.base64 != null ? { content: f.base64, encoding: "base64" } : { content: f.text, encoding: "utf-8" });
      tree.push({ path: f.path, mode: "100644", type: "blob", sha: b.sha });
    }
    const t = await this.req("POST", `/repos/${this.repo}/git/trees`, { base_tree: base.tree.sha, tree });
    const c = await this.req("POST", `/repos/${this.repo}/git/commits`, { message, tree: t.sha, parents: [baseCommit] });
    try {
      await this.req("PATCH", `/repos/${this.repo}/git/refs/heads/${encodeURIComponent(this.branch)}`, { sha: c.sha, force: false });
    } catch (e) {
      if (e.status === 422) { const x = new Error("CONFLICT"); x.conflict = true; throw x; }
      throw e;
    }
    return c.sha;
  },
};

function b64ToText(b64) {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}
