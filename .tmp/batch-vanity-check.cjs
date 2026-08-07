const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const aws = 'C:\\Program Files\\Amazon\\AWSCLIV2\\aws.exe';
const region = 'us-west-2';
const accounts = [
  '108','123','127','132','145','148','152','154','164','175','180','187','198','201','206','219','237','241','246','253','263','269','271','285','293','302','310','318','333','347','350','358','365','376','396','401','406','419','429','451','461','469','474','487','490','508','516','526','528','534','542','551','563','572','583','589','594','602','615','631','640','642','653','667','672','678','694','697','706','714','715','729','731','739','745','748','760','783','805','817','820','831','839','847','857','863','869','871','876','891','902','918','926','934','942','946','954','958','975','983'
];

function invoke(functionName, payload) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lambda-batch-'));
  const outputFile = path.join(outDir, 'output.json');
  execFileSync(aws, [
    'lambda',
    'invoke',
    '--function-name',
    functionName,
    '--region',
    region,
    '--cli-binary-format',
    'raw-in-base64-out',
    '--payload',
    JSON.stringify(payload),
    outputFile
  ], { stdio: 'ignore' });

  return JSON.parse(fs.readFileSync(outputFile, 'utf8'));
}

const results = [];
for (let index = 0; index < accounts.length; index += 1) {
  const accountNumber = accounts[index];
  process.stdout.write(`Processing ${index + 1}/${accounts.length}: ${accountNumber}\n`);

  try {
    const lambdaA = invoke('acme-lambda-a-account-lookup', {
      accountNumber,
      requestId: `batch-${accountNumber}`,
      traceId: `batch-${accountNumber}`
    });

    if (lambdaA.ok !== 'true' || !lambdaA.accountPhoneNumber) {
      results.push({ accountNumber, lambdaAStatus: lambdaA.status, vanityStatus: 'skipped' });
      continue;
    }

    const lambdaB = invoke('acme-lambda-b-vanity-generator', {
      accountPhoneNumber: lambdaA.accountPhoneNumber,
      requestId: `batch-${accountNumber}`,
      traceId: `batch-${accountNumber}`
    });

    results.push({
      accountNumber,
      phoneNumber: lambdaA.accountPhoneNumber,
      vanityStatus: lambdaB.status,
      returnedOptionCount: lambdaB.returnedOptionCount,
      vanityOption1: lambdaB.vanityOption1,
      vanityOption2: lambdaB.vanityOption2,
      vanityOption3: lambdaB.vanityOption3
    });
  } catch (error) {
    results.push({
      accountNumber,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

const vanityAccounts = results.filter((item) => item.vanityStatus === 'success');
console.log('\nVANITY_ACCOUNTS\n' + JSON.stringify(vanityAccounts, null, 2));
console.log('\nFULL_RESULTS\n' + JSON.stringify(results, null, 2));
