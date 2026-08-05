import { VanityCandidate } from "./types";

const DIGIT_TO_LETTERS: Record<string, string[]> = {
  "2": ["a", "b", "c"],
  "3": ["d", "e", "f"],
  "4": ["g", "h", "i"],
  "5": ["j", "k", "l"],
  "6": ["m", "n", "o"],
  "7": ["p", "q", "r", "s"],
  "8": ["t", "u", "v"],
  "9": ["w", "x", "y", "z"]
};

const WORD_BANK = [
  "account",
  "agent",
  "balance",
  "bank",
  "claim",
  "expert",
  "finance",
  "help",
  "invest",
  "loan",
  "money",
  "mortgage",
  "pay",
  "payment",
  "port",
  "premier",
  "save",
  "service",
  "sort",
  "sup",
  "support",
  "trust",
  "wealth"
];

const PROHIBITED_TERMS = new Set([
  "adult",
  "attack",
  "bomb",
  "drugs",
  "hate",
  "kill",
  "nude",
  "sex",
  "weapon"
]);

function encodeWord(word: string): string {
  return word
    .toLowerCase()
    .split("")
    .map((character) => {
      const digit = Object.entries(DIGIT_TO_LETTERS).find(([, letters]) =>
        letters.includes(character)
      )?.[0];

      return digit ?? "";
    })
    .join("");
}

function isPronounceable(word: string): boolean {
  const vowels = word.match(/[aeiou]/gi) ?? [];

  if (vowels.length === 0) {
    return false;
  }

  return !/[bcdfghjklmnpqrstvwxyz]{4,}/i.test(word);
}

function isRelevantWord(word: string): boolean {
  return [
    "account",
    "agent",
    "balance",
    "bank",
    "claim",
    "finance",
    "help",
    "invest",
    "loan",
    "money",
    "payment",
    "premier",
    "save",
    "service",
    "support",
    "trust",
    "wealth"
  ].includes(word);
}

function scoreCandidate(word: string, localDigits: string): VanityCandidate["score"] {
  const simplicity = word.length * 10 - (localDigits.length - word.length);
  const pronounceability = isPronounceable(word) ? 25 : 5;
  const memorability = new Set(word).size <= Math.ceil(word.length / 2) ? 18 : 10;
  const relevance = isRelevantWord(word) ? 15 : 0;
  const total = simplicity + pronounceability + memorability + relevance;

  return {
    simplicity,
    pronounceability,
    memorability,
    relevance,
    total
  };
}

export function generateVanityCandidates(phoneNumber: string): VanityCandidate[] {
  const localDigits = phoneNumber.slice(3);
  const ranked = new Map<string, VanityCandidate>();

  for (const word of WORD_BANK) {
    const normalizedWord = word.toLowerCase();

    if (PROHIBITED_TERMS.has(normalizedWord)) {
      continue;
    }

    const encodedWord = encodeWord(normalizedWord);
    let searchStartIndex = 0;

    while (searchStartIndex < localDigits.length) {
      const wordStartIndex = localDigits.indexOf(encodedWord, searchStartIndex);

      if (wordStartIndex === -1) {
        break;
      }

      const candidate: VanityCandidate = {
        vanityNumber: buildVanityNumber(phoneNumber, normalizedWord, wordStartIndex),
        word: normalizedWord,
        wordStartIndex,
        score: scoreCandidate(normalizedWord, localDigits)
      };

      const existingCandidate = ranked.get(candidate.vanityNumber);

      if (!existingCandidate || existingCandidate.score.total < candidate.score.total) {
        ranked.set(candidate.vanityNumber, candidate);
      }

      searchStartIndex = wordStartIndex + 1;
    }
  }

  return [...ranked.values()].sort((left, right) => {
    if (right.score.total !== left.score.total) {
      return right.score.total - left.score.total;
    }

    if (right.word.length !== left.word.length) {
      return right.word.length - left.word.length;
    }

    return left.vanityNumber.localeCompare(right.vanityNumber);
  });
}

function buildVanityNumber(phoneNumber: string, word: string, wordStartIndex: number): string {
  const areaCode = phoneNumber.slice(0, 3);
  const localDigits = phoneNumber.slice(3);
  const replacedLocal =
    localDigits.slice(0, wordStartIndex) +
    word.toUpperCase() +
    localDigits.slice(wordStartIndex + word.length);

  return `${areaCode}-${replacedLocal.slice(0, 3)}-${replacedLocal.slice(3)}`;
}