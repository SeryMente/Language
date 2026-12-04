import "./http-mock-drive.mjs";
process.env.ABDF_D02_BOOTSTRAP_FIXTURE="1";
process.env.ABDF_D02_BOOTSTRAP_ONESHOT="20261204-abdf-atomic-v2";
if(process.argv.at(-1)==="reserve")delete process.env.ABDF_D02_ATOMIC_ANCHOR_JSON;
