import { generateVanityCandidates } from '../stacks/lambda-B/src/vanity-scoring.ts';
import * as fs from 'node:fs';
import * as path from 'node:path';

const accounts = [
  '108','123','127','132','145','148','152','154','164','175','180','187','198','201','206','219','237','241','246','253','263','269','271','285','293','302','310','318','333','347','350','358','365','376','396','401','406','419','429','451','461','469','474','487','490','508','516','526','528','534','542','551','563','572','583','589','594','602','615','631','640','642','653','667','672','678','694','697','706','714','715','729','731','739','745','748','760','783','805','817','820','831','839','847','857','863','869','871','876','891','902','918','926','934','942','946','954','958','975','983'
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

      const top3 = candidates.slice(0, 3).map((candidate) => candidate.vanityNumber);
      results.push({
        accountNumber,
        status: 'success',
        phoneNumber,
        vanityCount: top3.length,
        vanityOption1: top3[0] ?? 'none',
        vanityOption2: top3[1] ?? 'none',
        vanityOption3: top3[2] ?? 'none'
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
  const outputPath = path.join(process.cwd(), '.tmp', 'vanity-summary.json');
  fs.writeFileSync(outputPath, JSON.stringify({ vanityAccounts, results }, null, 2), 'utf8');
  console.log(outputPath);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
