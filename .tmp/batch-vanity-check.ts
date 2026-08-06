import { generateVanityCandidates } from '../stacks/lambda-B/src/vanity-scoring.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

const accounts = [
  '108','123','127','132','145','148','152','154','164','175'
];

const apiBaseUrl = 'https://d3ot99cmewuv1b.cloudfront.net';

function normalizePhoneNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) return digits.slice(1);
  return digits;
}

const results: Array<{
  accountNumber: string;
  status: string;
  phoneNumber?: string;
  vanityCount?: number;
  vanityOption1?: string;
  vanityOption2?: string;
  vanityOption3?: string;
  top1CandidateClass?: string;
  top1QualityTier?: string;
  top1Score?: number;
  top1HasDigit?: boolean;
  fallbackOptionsInTop3?: number;
  highQualityOptionsInTop3?: number;
  error?: string;
}> = [];

async function main() {
  for (let index = 0; index < accounts.length; index += 1) {
    const accountNumber = accounts[index];
    process.stdout.write(`Processing ${index + 1}/${accounts.length}: ${accountNumber}\n`);

    try {
      const response = await fetch(`${apiBaseUrl}/accountLookup?accountNumber=${encodeURIComponent(accountNumber)}`);
      if (!response.ok) {
        results.push({ accountNumber, status: `http_${response.status}` });
        continue;
      }

      const payload = (await response.json()) as { phoneNumber?: string };
      const phoneNumber = payload.phoneNumber ? normalizePhoneNumber(payload.phoneNumber) : '';
      if (!phoneNumber) {
        results.push({ accountNumber, status: 'missing_phone' });
        continue;
      }

      const candidates = generateVanityCandidates(phoneNumber);
      if (candidates.length === 0) {
        results.push({ accountNumber, status: 'no_candidates', phoneNumber, vanityCount: 0 });
        continue;
      }

      const top3Candidates = candidates.slice(0, 3);
      const top3 = top3Candidates.map((candidate) => candidate.vanityNumber);
      const top1 = top3Candidates[0];

      results.push({
        accountNumber,
        status: 'success',
        phoneNumber,
        vanityCount: top3.length,
        vanityOption1: top3[0] ?? 'none',
        vanityOption2: top3[1] ?? 'none',
        vanityOption3: top3[2] ?? 'none',
        top1CandidateClass: top1?.candidateClass,
        top1QualityTier: top1?.qualityTier,
        top1Score: top1?.score.total,
        top1HasDigit: /\d/.test(top1?.vanityNumber ?? ''),
        fallbackOptionsInTop3: top3Candidates.filter((candidate) => candidate.candidateClass === 'fallback').length,
        highQualityOptionsInTop3: top3Candidates.filter((candidate) => candidate.qualityTier === 'high').length
      });
    } catch (error) {
      results.push({
        accountNumber,
        status: 'error',
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  const vanityAccounts = results.filter((entry) => entry.status === 'success');
  const total = results.length;
  const success = vanityAccounts.length;
  const top1HasDigit = vanityAccounts.filter((entry) => entry.top1HasDigit).length;
  const top1HighQuality = vanityAccounts.filter((entry) => entry.top1QualityTier === 'high').length;
  const top1ClassBreakdown = vanityAccounts.reduce<Record<string, number>>((accumulator, entry) => {
    const key = entry.top1CandidateClass ?? 'unknown';
    accumulator[key] = (accumulator[key] ?? 0) + 1;
    return accumulator;
  }, {});
  const totalFallbackOptionsInTop3 = vanityAccounts.reduce(
    (sum, entry) => sum + (entry.fallbackOptionsInTop3 ?? 0),
    0
  );
  const totalHighQualityOptionsInTop3 = vanityAccounts.reduce(
    (sum, entry) => sum + (entry.highQualityOptionsInTop3 ?? 0),
    0
  );

  const outputPath = path.join(process.cwd(), '.tmp', 'vanity-summary.json');
  fs.writeFileSync(
    outputPath,
    JSON.stringify(
      {
        qualityDashboard: {
          total,
          success,
          top1HasDigit,
          top1HighQuality,
          top1ClassBreakdown,
          totalFallbackOptionsInTop3,
          totalHighQualityOptionsInTop3,
          highQualityTop3Rate: Number((totalHighQualityOptionsInTop3 / Math.max(1, success * 3)).toFixed(3))
        },
        vanityAccounts,
        results
      },
      null,
      2
    ),
    'utf8'
  );
  console.log(outputPath);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
