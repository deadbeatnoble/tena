export type CorpusDocument = {
  slug: string;
  title: string;
  issuer: string;
  year: number;
  version: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  downloadUrl: string;
  attribution: string;
  requiredPhrases: string[];
  rejectedPhrases: string[];
};

export const APPROVED_CORPUS: CorpusDocument[] = [
  {
    slug: "who-sick-child-community-2020",
    title:
      "Caring for the sick child in the community: adaptation for high HIV or TB settings. Chart booklet",
    issuer: "World Health Organization and UNICEF",
    year: 2020,
    version: "ISBN 978-92-4-001736-8",
    license: "CC BY-NC-SA 3.0 IGO",
    licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/3.0/igo/",
    sourceUrl: "https://www.who.int/publications/i/item/9789240017368",
    downloadUrl:
      "https://iris.who.int/server/api/core/bitstreams/e163c672-456a-4224-949c-2d84a0a120a3/content",
    attribution:
      "Caring for the sick child in the community: a training course for community health workers, adaptation for high HIV or TB settings. Chart booklet. Geneva: World Health Organization; 2020. Licence: CC BY-NC-SA 3.0 IGO.",
    requiredPhrases: ["CC BY-NC-SA 3.0 IGO"],
    rejectedPhrases: ["All rights reserved. Publications of the World Health Organization are available"],
  },
  {
    slug: "who-sick-young-infant-2019",
    title:
      "Integrated Management of Childhood Illness: management of the sick young infant aged up to 2 months. IMCI chart booklet",
    issuer: "World Health Organization",
    year: 2019,
    version: "ISBN 978-92-4-151636-5",
    license: "CC BY-NC-SA 3.0 IGO",
    licenseUrl: "https://creativecommons.org/licenses/by-nc-sa/3.0/igo/",
    sourceUrl: "https://www.who.int/publications/i/item/9789241516365",
    downloadUrl:
      "https://iris.who.int/server/api/core/bitstreams/e5a2ace4-c5ae-462d-b28c-1ac1d1a351ca/content",
    attribution:
      "Integrated Management of Childhood Illness: management of the sick young infant aged up to 2 months. IMCI chart booklet. Geneva: World Health Organization; 2019. Licence: CC BY-NC-SA 3.0 IGO.",
    requiredPhrases: ["CC BY-NC-SA 3.0 IGO"],
    rejectedPhrases: [],
  },
];

export const SAMPLE_QUESTIONS = [
  "What danger signs does the community sick-child chart booklet list?",
  "How does the young-infant chart booklet describe fast breathing?",
  "Which problems does the community chart say should be referred urgently?",
  "What does the young-infant chart say about feeding a young infant?",
];

export function licenseAllowsIngest(text: string, document: CorpusDocument): boolean {
  const sample = text.slice(0, 12000);
  const hasRequired = document.requiredPhrases.every((phrase) => sample.includes(phrase));
  const hasRejected = document.rejectedPhrases.some((phrase) => sample.includes(phrase));
  return hasRequired && !hasRejected;
}
