import { expect, it } from "vitest";
import { inviteLink } from "./proxy";

it("il link di invito porta proxy e token nel frammento, codificati", () => {
  const link = inviteLink("https://proxy.example.workers.dev", "a+b/c=d");
  expect(link).toBe(`${location.origin}/#/setup?proxy=https%3A%2F%2Fproxy.example.workers.dev&token=a%2Bb%2Fc%3Dd`);
  const params = new URLSearchParams(link.split("#/setup?")[1]);
  expect(params.get("token")).toBe("a+b/c=d");
});
