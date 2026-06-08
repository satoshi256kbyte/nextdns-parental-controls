import "dotenv/config";
import { NextDnsClient, type DenylistEntry } from "../src/nextdns-client.js";

// --- 環境変数バリデーション ---

function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(
      `[ERROR] 環境変数 ${name} が設定されていません。.envファイルを確認してください。`
    );
    process.exit(1);
  }
  return value;
}

const apiKey = getRequiredEnv("NEXTDNS_API_KEY");
const profileId = getRequiredEnv("NEXTDNS_PROFILE_ID");
const targetDomain = getRequiredEnv("TARGET_DOMAIN");

// --- ヘルパー関数 ---

function printDenylist(entries: DenylistEntry[]): void {
  console.log(`  拒否リスト (${entries.length}件):`);
  for (const entry of entries) {
    const status = entry.active ? "有効" : "無効";
    console.log(`    - ${entry.id} [${status}]`);
  }
}

function findTargetEntry(
  entries: DenylistEntry[],
  domain: string
): DenylistEntry | undefined {
  return entries.find((entry) => entry.id === domain);
}

// --- メイン検証フロー ---

async function main(): Promise<void> {
  console.log("=== NextDNS PoC 検証スクリプト ===\n");
  console.log(`プロファイルID: ${profileId}`);
  console.log(`対象ドメイン: ${targetDomain}\n`);

  const client = new NextDnsClient({ apiKey, profileId });

  // Step 1: 拒否リスト取得（API疎通確認）
  console.log("--- Step 1: 拒否リスト取得（API疎通確認） ---");
  const initialEntries = await client.getDenylist();
  printDenylist(initialEntries);

  const initialTarget = findTargetEntry(initialEntries, targetDomain);
  if (!initialTarget) {
    console.error(
      `\n[ERROR] 対象ドメイン "${targetDomain}" が拒否リストに存在しません。TARGET_DOMAINを確認してください。`
    );
    process.exit(1);
  }
  const currentStatus = initialTarget.active ? "有効" : "無効";
  console.log(`\n  対象ドメインの現在の状態: ${currentStatus}\n`);

  // Step 2: active=false に変更
  console.log("--- Step 2: active=false に変更 ---");
  await client.updateDenylistEntry(targetDomain, false);
  console.log(`  ${targetDomain} を無効化しました。\n`);

  // Step 3: 変更が反映されたことを確認
  console.log("--- Step 3: 無効化の確認 ---");
  const afterDisable = await client.getDenylist();
  const disabledEntry = findTargetEntry(afterDisable, targetDomain);
  if (disabledEntry && disabledEntry.active === false) {
    console.log(`  ✓ ${targetDomain} が無効化されていることを確認しました。\n`);
  } else {
    console.error(
      `  ✗ ${targetDomain} の無効化が反映されていません。\n`
    );
    process.exit(1);
  }

  // Step 4: active=true に復元
  console.log("--- Step 4: active=true に復元 ---");
  await client.updateDenylistEntry(targetDomain, true);
  console.log(`  ${targetDomain} を有効化しました。\n`);

  // Step 5: 復元が反映されたことを確認
  console.log("--- Step 5: 有効化の確認 ---");
  const afterEnable = await client.getDenylist();
  const enabledEntry = findTargetEntry(afterEnable, targetDomain);
  if (enabledEntry && enabledEntry.active === true) {
    console.log(`  ✓ ${targetDomain} が有効化されていることを確認しました。\n`);
  } else {
    console.error(
      `  ✗ ${targetDomain} の有効化が反映されていません。\n`
    );
    process.exit(1);
  }

  // 完了
  console.log("=== PoC検証完了: すべてのステップが成功しました ===");
}

main().catch((error: unknown) => {
  if (error instanceof Error) {
    console.error(`\n${error.message}`);
  } else {
    console.error(`\n[ERROR] 予期しないエラーが発生しました:`, error);
  }
  process.exit(1);
});
