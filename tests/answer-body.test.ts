import { describe, expect, it } from "vitest";
import { parseAnswerBlocks } from "../src/components/AnswerBody";

describe("parseAnswerBlocks", () => {
  it("keeps the original wording while grouping hyphen lists", () => {
    const text = [
      "The chart lists these danger signs:",
      "- Cough for 14 days or more",
      "- Blood in stool",
      "For a child age 6 months up to 5 years, the chart also lists MUAC strap colours.",
    ].join("\n");

    expect(parseAnswerBlocks(text)).toEqual([
      { type: "p", text: "The chart lists these danger signs:" },
      { type: "ul", items: ["Cough for 14 days or more", "Blood in stool"] },
      {
        type: "p",
        text: "For a child age 6 months up to 5 years, the chart also lists MUAC strap colours.",
      },
    ]);
  });

  it("keeps numbered instructions as an ordered list", () => {
    const text = ["Give the medicine as follows:", "1. Check the expiry date", "2. Give the first dose now"].join(
      "\n",
    );

    expect(parseAnswerBlocks(text)).toEqual([
      { type: "p", text: "Give the medicine as follows:" },
      { type: "ol", items: ["Check the expiry date", "Give the first dose now"] },
    ]);
  });
});
