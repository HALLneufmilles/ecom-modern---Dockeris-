module.exports = {
  rootDir: "../../..",
  testEnvironment: "node",
  modulePathIgnorePatterns: ["<rootDir>/.medusa/"],
  testMatch: ["<rootDir>/integration-tests/http/staff-auth.spec.ts", "<rootDir>/integration-tests/http/staff-provisioning.spec.ts"],
  transform: {
    "^.+\\.[jt]s$": [
      "@swc/jest",
      { jsc: { parser: { syntax: "typescript", decorators: true } } },
    ],
  },
  setupFiles: ["<rootDir>/integration-tests/setup.js"],
}
