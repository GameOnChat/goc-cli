const { generateSessionId } = require("../src/session");

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("generateSessionId", () => {
  it("returns a valid UUID v4 string", () => {
    const id = generateSessionId();
    expect(id).toMatch(UUID_V4_REGEX);
  });

  it("returns a different value on each call", () => {
    const first = generateSessionId();
    const second = generateSessionId();
    expect(first).not.toBe(second);
  });
});
