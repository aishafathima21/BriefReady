// Copy into the React project. Keep one instance per brief.
export function briefReady(base = "http://127.0.0.1:4000", token) {
  async function call(method, path = "", body) {
    const response = await fetch(base + "/api/brief" + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    if (response.status === 204) return;
    if (response.ok && path === "/export") return response.text();
    const data = await response.json();
    if (!response.ok)
      throw Object.assign(Error(data.error), {
        status: response.status,
        fields: data.fields,
      });
    return data;
  }
  async function analyse(path, body) {
    try {
      return await call("POST", path, body);
    } catch (error) {
      // Only these API responses occur before the database write. Never
      // replay an ambiguous network failure or a rate-limited request.
      if (
        (error.status === 502 &&
          error.message === "Analysis failed or returned invalid evidence. Retry or check provider configuration.") ||
        (error.status === 504 && error.message === "Analysis timed out")
      )
        return call("POST", path, body);
      throw error;
    }
  }
  return {
    async create(message) {
      if (token) throw Error("Use a new client for a new brief");
      const data = await analyse("", { message });
      token = data.token;
      return data;
    },
    load: () => call("GET"),
    edit: (version, brief) => call("PATCH", "", { version, brief }),
    reply: (version, message) => analyse("/replies", { version, message }),
    review: (version, decision, brief) =>
      call("POST", "/review", { version, decision, brief }),
    approve: (version, acknowledgeOpenItems = false) =>
      call("POST", "/approve", { version, acknowledgeOpenItems }),
    exportText: () => call("GET", "/export"),
    erase: () => call("DELETE"),
  };
}
