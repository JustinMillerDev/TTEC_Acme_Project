import { VanityCandidate, VanityCandidateClass, VanityQualityTier } from "./types";
import * as fs from "node:fs";
import * as path from "node:path";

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

interface WordMatch {
  word: string;
  start: number;
  end: number;
  source: "priority" | "secondary";
}

interface Replacement {
  start: number;
  end: number;
  text: string;
}

const DICTIONARY_FILE_NAMES = {
  primaryJson: "vanity-words.json",
  mediumTxt: "google-10000-english-usa-no-swears-medium.txt",
  shortTxt: "google-10000-english-usa-no-swears-short.txt"
} as const;

const MIN_HIGH_QUALITY_NON_FALLBACK_CANDIDATES = 2;
const MIN_QUALITY_SCORE = 50;
const MAX_FALLBACK_IN_TOP3_WITH_HIGH_QUALITY = 1;
const HIGH_QUALITY_PRIORITY_BONUS = 20;
const HIGH_QUALITY_MIXED_PRIORITY_BONUS = 10;
const SECONDARY_SHORT_SINGLE_WORD_PENALTY = 18;

function normalizeWord(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return /^[a-z]+$/.test(normalized) ? normalized : null;
}

function loadWordsFromJson(dictionaryPath: string): string[] {
  const parsed = JSON.parse(fs.readFileSync(dictionaryPath, "utf8"));

  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed
    .map((entry) => (typeof entry === "string" ? normalizeWord(entry) : null))
    .filter((entry): entry is string => entry !== null);
}

function loadWordsFromTxt(dictionaryPath: string): string[] {
  return fs
    .readFileSync(dictionaryPath, "utf8")
    .split(/\r?\n/)
    .map((word) => normalizeWord(word))
    .filter((word): word is string => word !== null);
}

function loadVanityWordSets(): {
  priorityWords: string[];
  secondaryWords: string[];
  allWords: string[];
} {
  const priorityWords = loadWordsFromJson(path.join(__dirname, DICTIONARY_FILE_NAMES.primaryJson));
  const mediumWords = loadWordsFromTxt(path.join(__dirname, DICTIONARY_FILE_NAMES.mediumTxt));
  const shortWords = loadWordsFromTxt(path.join(__dirname, DICTIONARY_FILE_NAMES.shortTxt));

  const mergedSecondary = new Set<string>();
  for (const word of [...mediumWords, ...shortWords]) {
    mergedSecondary.add(word);
  }

  const prioritySet = new Set(priorityWords);
  const secondaryWords = [...mergedSecondary].filter((word) => !prioritySet.has(word));

  return {
    priorityWords,
    secondaryWords,
    allWords: [...new Set([...priorityWords, ...secondaryWords])]
  };
}

const WORD_SETS = loadVanityWordSets();
const vanityWords = WORD_SETS.allWords;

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
  return vanityWords.includes(word);
}

function scoreCandidate(
  words: string[],
  localDigits: string,
  coverage: number,
  starts: number[],
  sources: Array<"priority" | "secondary">
): VanityCandidate["score"] {
  const normalizedWords = words.map((word) => word.toLowerCase());
  const pronounceableWordCount = normalizedWords.filter(isPronounceable).length;
  const relevantWordCount = normalizedWords.filter(isRelevantWord).length;
  const shortWordCount = normalizedWords.filter((word) => word.length >= 3 && word.length <= 4).length;
  const priorityWordCount = sources.filter((source) => source === "priority").length;
  const isSecondaryShortSingleWord =
    words.length === 1 && shortWordCount === 1 && sources[0] === "secondary";
  const hasPrefixPlacement = starts.some((start) => start === 0);
  const hasSuffixPlacement = starts.some((start, index) => start + normalizedWords[index].length >= localDigits.length);
  const midpoint = Math.floor(localDigits.length / 2);
  const hasMiddlePlacement = starts.some((start) => Math.abs(start - midpoint) <= 1);

  const simplicity =
    coverage * 8 +
    (hasPrefixPlacement ? 8 : 0) +
    (hasSuffixPlacement ? 6 : 0) +
    (hasMiddlePlacement ? 4 : 0) -
    (words.length - 1) * 6;
  const pronounceability = Math.round((pronounceableWordCount / words.length) * 25);
  const memorability =
    8 +
    shortWordCount * 4 +
    (new Set(normalizedWords.join("")).size <= Math.ceil(normalizedWords.join("").length / 2) ? 8 : 4);
  const relevance =
    Math.round((relevantWordCount / words.length) * 15) +
    priorityWordCount * 14 -
    (isSecondaryShortSingleWord ? SECONDARY_SHORT_SINGLE_WORD_PENALTY : 0);
  const total = simplicity + pronounceability + memorability + relevance;

  return {
    simplicity,
    pronounceability,
    memorability,
    relevance,
    total
  };
}

function classifyPhraseCandidate(
  firstSource: "priority" | "secondary",
  secondSource: "priority" | "secondary"
): VanityCandidateClass {
  if (firstSource !== secondSource) {
    return "mixed_phrase";
  }

  return firstSource === "priority" ? "priority_word" : "secondary_word";
}

function countDigitSegments(value: string): number {
  return (value.match(/\d+/g) ?? []).length;
}

function isShortSecondarySingleWord(candidate: VanityCandidate): boolean {
  const words = candidate.word.split(" ").filter((word) => word.length > 0);
  return candidate.candidateClass === "secondary_word" && words.length === 1 && words[0].length <= 4;
}

function resolveQualityTier(candidate: VanityCandidate): VanityQualityTier {
  if (candidate.candidateClass === "fallback") {
    return "low";
  }

  if (isShortSecondarySingleWord(candidate)) {
    return "low";
  }

  const words = candidate.word.split(" ").filter((word) => word.length > 0);
  const hasLongToken = words.some((word) => word.length >= 4);
  const localVanity = candidate.vanityNumber.split("-").slice(1).join("");
  const unresolvedDigitSegments = countDigitSegments(localVanity);

  if (hasLongToken && unresolvedDigitSegments <= 2 && candidate.score.total >= MIN_QUALITY_SCORE) {
    return "high";
  }

  return "low";
}

function withQualityTier(candidates: VanityCandidate[]): VanityCandidate[] {
  return candidates.map((candidate) => ({
    ...candidate,
    qualityTier: resolveQualityTier(candidate)
  }));
}

function applySelectivePriorityBoost(candidates: VanityCandidate[]): VanityCandidate[] {
  return candidates.map((candidate) => {
    if (candidate.qualityTier !== "high") {
      return candidate;
    }

    if (candidate.candidateClass === "priority_word") {
      return {
        ...candidate,
        score: {
          ...candidate.score,
          relevance: candidate.score.relevance + HIGH_QUALITY_PRIORITY_BONUS,
          total: candidate.score.total + HIGH_QUALITY_PRIORITY_BONUS
        }
      };
    }

    if (candidate.candidateClass === "mixed_phrase") {
      return {
        ...candidate,
        score: {
          ...candidate.score,
          relevance: candidate.score.relevance + HIGH_QUALITY_MIXED_PRIORITY_BONUS,
          total: candidate.score.total + HIGH_QUALITY_MIXED_PRIORITY_BONUS
        }
      };
    }

    return candidate;
  });
}

function findWordMatchesFromDictionary(
  localDigits: string,
  words: string[],
  source: "priority" | "secondary"
): WordMatch[] {
  const matches: WordMatch[] = [];

  for (const word of words) {
    if (word.length < 3 || PROHIBITED_TERMS.has(word)) {
      continue;
    }

    const encodedWord = encodeWord(word);
    let searchStartIndex = 0;

    while (searchStartIndex < localDigits.length) {
      const wordStartIndex = localDigits.indexOf(encodedWord, searchStartIndex);

      if (wordStartIndex === -1) {
        break;
      }

      matches.push({
        word,
        start: wordStartIndex,
        end: wordStartIndex + word.length,
        source
      });

      searchStartIndex = wordStartIndex + 1;
    }
  }

  return matches;
}

function findWordMatches(localDigits: string): WordMatch[] {
  return [
    ...findWordMatchesFromDictionary(localDigits, WORD_SETS.priorityWords, "priority"),
    ...findWordMatchesFromDictionary(localDigits, WORD_SETS.secondaryWords, "secondary")
  ];
}

function applyReplacements(localDigits: string, replacements: Replacement[]): string {
  const ordered = [...replacements].sort((left, right) => right.start - left.start);
  let rewritten = localDigits;

  for (const replacement of ordered) {
    rewritten =
      rewritten.slice(0, replacement.start) + replacement.text.toUpperCase() + rewritten.slice(replacement.end);
  }

  return rewritten;
}

function buildCandidate(
  phoneNumber: string,
  localDigits: string,
  words: string[],
  replacements: Replacement[],
  candidateClass: VanityCandidateClass,
  sources: Array<"priority" | "secondary"> = []
): VanityCandidate {
  const rewrittenLocal = applyReplacements(localDigits, replacements);
  const coverage = replacements.reduce((total, replacement) => total + (replacement.end - replacement.start), 0);
  const starts = replacements.map((replacement) => replacement.start);

  return {
    vanityNumber: `${phoneNumber.slice(0, 3)}-${rewrittenLocal.slice(0, 3)}-${rewrittenLocal.slice(3)}`,
    word: words.join(" "),
    wordStartIndex: Math.min(...starts),
    candidateClass,
    qualityTier: "low",
    score: scoreCandidate(words, localDigits, coverage, starts, sources)
  };
}

function addSingleWordCandidates(phoneNumber: string, localDigits: string, matches: WordMatch[]): VanityCandidate[] {
  return matches.map((match) =>
    buildCandidate(phoneNumber, localDigits, [match.word], [
      {
        start: match.start,
        end: match.end,
        text: match.word
      }
    ], match.source === "priority" ? "priority_word" : "secondary_word", [match.source])
  );
}

function addPhraseCandidates(phoneNumber: string, localDigits: string, matches: WordMatch[]): VanityCandidate[] {
  const phrases: VanityCandidate[] = [];

  for (let firstIndex = 0; firstIndex < matches.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < matches.length; secondIndex += 1) {
      const first = matches[firstIndex];
      const second = matches[secondIndex];

      if (first.end > second.start) {
        continue;
      }

      if (second.start - first.end > 2) {
        continue;
      }

      phrases.push(
        buildCandidate(phoneNumber, localDigits, [first.word, second.word], [
          {
            start: first.start,
            end: first.end,
            text: first.word
          },
          {
            start: second.start,
            end: second.end,
            text: second.word
          }
        ], classifyPhraseCandidate(first.source, second.source), [first.source, second.source])
      );
    }
  }

  return phrases;
}

function buildFallbackToken(segment: string, strategy: number): string {
  return segment
    .split("")
    .map((digit) => {
      if (digit === "0") {
        return ["0", "o", "q"][strategy % 3];
      }

      if (digit === "1") {
        return ["1", "i", "l"][strategy % 3];
      }

      const letters = DIGIT_TO_LETTERS[digit];

      if (!letters) {
        return digit;
      }

      return letters[strategy % letters.length] ?? letters[0];
    })
    .join("");
}

function addFallbackCandidates(phoneNumber: string, localDigits: string): VanityCandidate[] {
  const candidates: VanityCandidate[] = [];
  const windows = [
    { start: 0, length: 4 },
    { start: 1, length: 4 },
    { start: 3, length: 4 },
    { start: 0, length: 3 },
    { start: 2, length: 3 },
    { start: 4, length: 3 }
  ].filter((window) => window.start + window.length <= localDigits.length);

  for (const window of windows) {
    const segment = localDigits.slice(window.start, window.start + window.length);

    for (let strategy = 0; strategy < 3; strategy += 1) {
      const token = buildFallbackToken(segment, strategy);
      candidates.push(
        buildCandidate(phoneNumber, localDigits, [token], [
          {
            start: window.start,
            end: window.start + window.length,
            text: token
          }
        ], "fallback")
      );
    }
  }

  return candidates;
}

function uniqueByVanityNumber(candidates: VanityCandidate[]): VanityCandidate[] {
  const unique = new Map<string, VanityCandidate>();

  for (const candidate of candidates) {
    const existing = unique.get(candidate.vanityNumber);

    if (!existing || existing.score.total < candidate.score.total) {
      unique.set(candidate.vanityNumber, candidate);
    }
  }

  return [...unique.values()];
}

function dedupePreservingOrder(candidates: VanityCandidate[]): VanityCandidate[] {
  const seen = new Set<string>();
  const deduped: VanityCandidate[] = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.vanityNumber)) {
      continue;
    }

    seen.add(candidate.vanityNumber);
    deduped.push(candidate);
  }

  return deduped;
}

function sortCandidates(candidates: VanityCandidate[]): VanityCandidate[] {
  return [...candidates].sort((left, right) => {
    const leftIsFallback = left.candidateClass === "fallback";
    const rightIsFallback = right.candidateClass === "fallback";

    if (leftIsFallback !== rightIsFallback) {
      return leftIsFallback ? 1 : -1;
    }

    if (right.score.total !== left.score.total) {
      return right.score.total - left.score.total;
    }

    const leftWordCount = left.word.split(" ").length;
    const rightWordCount = right.word.split(" ").length;

    if (leftWordCount !== rightWordCount) {
      return leftWordCount - rightWordCount;
    }

    const leftFirstWordLength = left.word.split(" ")[0]?.length ?? 0;
    const rightFirstWordLength = right.word.split(" ")[0]?.length ?? 0;

    if (rightFirstWordLength !== leftFirstWordLength) {
      return rightFirstWordLength - leftFirstWordLength;
    }

    if (right.word.length !== left.word.length) {
      return right.word.length - left.word.length;
    }

    return left.vanityNumber.localeCompare(right.vanityNumber);
  });
}

function enforceTop3Composition(candidates: VanityCandidate[]): VanityCandidate[] {
  const hasHighQualityRealWord = candidates.some(
    (candidate) => candidate.qualityTier === "high" && candidate.candidateClass !== "fallback"
  );
  const nonFallbackAvailable = candidates.filter((candidate) => candidate.candidateClass !== "fallback").length;
  const minNonFallbackInTop3 = Math.min(2, nonFallbackAvailable, 3);

  if (candidates.length <= 3) {
    return candidates;
  }

  const selected: VanityCandidate[] = [];
  const selectedNumbers = new Set<string>();
  let fallbackCount = 0;
  let selectedNonFallback = 0;

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];

    if (selected.length >= 3) {
      break;
    }

    const remainingSlotsAfterPick = 3 - (selected.length + 1);
    const remainingNonFallbackAfterPick = candidates
      .slice(index + 1)
      .filter((item) => item.candidateClass !== "fallback" && !selectedNumbers.has(item.vanityNumber)).length;
    const neededNonFallbackAfterPick = Math.max(
      0,
      minNonFallbackInTop3 -
        (selectedNonFallback + (candidate.candidateClass === "fallback" ? 0 : 1))
    );

    if (neededNonFallbackAfterPick > remainingSlotsAfterPick || neededNonFallbackAfterPick > remainingNonFallbackAfterPick) {
      continue;
    }

    if (
      hasHighQualityRealWord &&
      candidate.candidateClass === "fallback" &&
      fallbackCount >= MAX_FALLBACK_IN_TOP3_WITH_HIGH_QUALITY
    ) {
      continue;
    }

    selected.push(candidate);
    selectedNumbers.add(candidate.vanityNumber);

    if (candidate.candidateClass === "fallback") {
      fallbackCount += 1;
    } else {
      selectedNonFallback += 1;
    }
  }

  if (selected.length < 3) {
    for (const candidate of candidates) {
      if (selected.length >= 3) {
        break;
      }

      if (selectedNumbers.has(candidate.vanityNumber)) {
        continue;
      }

      selected.push(candidate);
      selectedNumbers.add(candidate.vanityNumber);
    }
  }

  const remainder = candidates.filter((candidate) => !selectedNumbers.has(candidate.vanityNumber));
  return [...selected, ...remainder];
}

export function generateVanityCandidates(phoneNumber: string): VanityCandidate[] {
  const localDigits = phoneNumber.slice(3);
  const matches = findWordMatches(localDigits);

  const exactCandidates = applySelectivePriorityBoost(withQualityTier(uniqueByVanityNumber([
    ...addSingleWordCandidates(phoneNumber, localDigits, matches),
    ...addPhraseCandidates(phoneNumber, localDigits, matches)
  ])));

  const highQualityNonFallback = exactCandidates.filter((candidate) => candidate.qualityTier === "high");
  const lowQualityNonFallback = exactCandidates.filter((candidate) => candidate.qualityTier === "low");

  const fallbackCandidates =
    highQualityNonFallback.length >= MIN_HIGH_QUALITY_NON_FALLBACK_CANDIDATES
      ? []
      : withQualityTier(addFallbackCandidates(phoneNumber, localDigits));

  const ranked = [
    ...sortCandidates(highQualityNonFallback),
    ...sortCandidates(fallbackCandidates),
    ...sortCandidates(lowQualityNonFallback)
  ];

  return enforceTop3Composition(dedupePreservingOrder(ranked));
}