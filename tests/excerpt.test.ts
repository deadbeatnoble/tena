import { describe, expect, it } from "vitest";
import { splitExcerpt } from "../src/lib/excerpt";

describe("splitExcerpt", () => {
  it("breaks chart lists into readable lines without changing the words", () => {
    const text =
      "Cough for 14 days or more; Diarrhoea for 14 days or more; Blood in stool";
    expect(splitExcerpt(text)).toEqual([
      "Cough for 14 days or more;",
      "Diarrhoea for 14 days or more;",
      "Blood in stool",
    ]);
  });
});
