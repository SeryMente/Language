import test from "node:test";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {opusPacketSamples,oggOpusDuration,webmOpusDuration} from "../src/lib/d02-opus-duration.mjs";
import {ogg,webm,chrome} from "./fixtures/opus-duration.mjs";
// Synthetic originals from real FFmpeg libopus and desktop Chromium MediaRecorder.
// Independent FFmpeg decode produced 6576 mono samples (137ms) and 11520 stereo samples (240ms).
test("Ogg Opus counts packets, pre-skip and EOS trim, not declared metadata",()=>assert.equal(oggOpusDuration(ogg),137));
test("FFmpeg WebM Opus counts delay and discard padding",()=>assert.equal(webmOpusDuration(webm),137));
test("desktop Chromium MediaRecorder Opus (synthetic oscillator) matches decoded samples",()=>assert.equal(webmOpusDuration(chrome),240));
test("reject mismatched format, truncated or corrupt inputs",()=>{for(const [fn,b] of [[oggOpusDuration,ogg],[webmOpusDuration,webm],[webmOpusDuration,chrome]]){assert.throws(()=>fn(b.subarray(0,-1)),/no acreditada/);assert.throws(()=>fn(Buffer.from("not audio")),/no acreditada/);}const b=Buffer.from(ogg);b[200]^=1;assert.throws(()=>oggOpusDuration(b),/no acreditada/);assert.throws(()=>oggOpusDuration(webm));assert.throws(()=>webmOpusDuration(ogg));});
test("Opus frame-length and duration bounds",()=>{assert.equal(opusPacketSamples(Buffer.from([0xf8,1])),960);assert.equal(opusPacketSamples(Buffer.from([0xf9,1,2])),1920);assert.equal(opusPacketSamples(Buffer.from([0xfa,1,2,3])),1920);assert.equal(opusPacketSamples(Buffer.from([0xfb,3,1,2,3])),2880);for(const b of [[0xfa,9,1],[0xf9,1],[0xfb,0],[0xfb,7,1,2,3,4,5,6,7],[0xfb,0x41,255]])assert.throws(()=>opusPacketSamples(Buffer.from(b)));});
test("reject unsupported codecs and laced WebM blocks",()=>{const b=Buffer.from(webm),i=b.indexOf("A_OPUS");assert(i>0);b[i+2]=0x58;assert.throws(()=>webmOpusDuration(b));const c=Buffer.from(chrome),j=c.indexOf(Buffer.from([0xa3,0xd1,0x81,0,0,0x80]));assert(j>0);c[j+5]|=2;assert.throws(()=>webmOpusDuration(c));});

test("fixture bytes match independent decoded-reference hashes",()=>{for(const [b,h] of [[ogg,"9fc14702e1d745865062f66237c96dd5b4d0ce8f69b4f7b4e0be9bf6b2bde7fe"],[webm,"6c82c3b6ae3d0b61aff5b1d4cbe96b53535370bb832ddb58a2326f6dd7704440"],[chrome,"b3148252ecd9af537b6cb6471a1873c358e1723442295eb260f478554cac9a44"]])assert.equal(createHash("sha256").update(b).digest("hex"),h);});
