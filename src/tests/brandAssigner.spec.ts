import { assignBrandIfKnown } from "../common/brands";
import { countryCodes } from "../config/enums";
import { sources } from "../sites/sources";

jest.mock("../../data/brandConnections.json", () =>
  require("../../data/__mocks__/brandConnections.mock.json")
);
jest.mock("../../data/brandsMapping.json", () =>
  require("../../data/__mocks__/brandsMapping.mock.json")
);

describe("assignBrandIfKnown", () => {
  it("handles diacritics – Babē → Babe", async () => {
    const result = await assignBrandIfKnown(countryCodes.lt, sources.APO, {
      title: "Babē soothing cream 50ml",
    });
    expect(result).toBe("babe");
  });

  it("ignores BIO and NEB", async () => {
    const result = await assignBrandIfKnown(countryCodes.lt, sources.APO, {
      title: "Power BIO multivitamin pack",
    });
    expect(result).toBeNull(); // should not match a brand
  });

  it("keeps same brand across connected aliases", async () => {
    // title includes BOTH aliases to ensure only one is chosen
    const result = await assignBrandIfKnown(countryCodes.lt, sources.APO, {
      title: "Zimpli Kids Baff-Bombz magic powder",
    });
    expect(result === "zimpli kids" || result === "baff-bombz").toBe(true);
  });

  it("HAPPY must be CAPS", async () => {
    const shouldFail = await assignBrandIfKnown(countryCodes.lt, sources.APO, {
      title: "Happy baby wet wipes",
    });
    expect(shouldFail).toBeNull();

    const shouldPass = await assignBrandIfKnown(countryCodes.lt, sources.APO, {
      title: "HAPPY baby wet wipes",
    });
    expect(shouldPass).toBe("happy");
  });
});
