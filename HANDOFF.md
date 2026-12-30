# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Add machines from photos" · **Branch:** claude/project-thread-ua58jp

## This PR: Cosmos deploys pass the lookup key to the server

- `infra/instance/refresh-env.sh` copied a fixed list of secret keys; AI_LOOKUP, AWS_LOOKUP_ACCESS_KEY_ID/SECRET and the
  AI_LOOKUP_MODEL / AI_LOOKUP_REGION / AI_PLATE_MODEL overrides were missing, so Cosmos never turned the lookup on.
- Done 30 Dec: IAM user uptimo-lookup (policy uptimo-bedrock-runtime) in both accounts; demo SSM lookup-* set (key
  06:08Z); prod secret uptimo/staging now has the 3 lookup keys (key 06:11Z). Replace both keys by 30 Mar 2027.

## Blocked

- Prod account Bedrock quotas are 0 (Nova 2 Lite TPM/tokens per day, Qwen3-VL Mumbai RPM/TPM): plate reading and lookup
  both fail on Cosmos/Resource until AWS raises them. The demo account works.

## Next

- Quota increase in prod, then a real lookup test on Cosmos; re-score on real plates; "Add photos" on the machine page.
