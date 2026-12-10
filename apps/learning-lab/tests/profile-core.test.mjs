import test from "node:test";
import assert from "node:assert/strict";
import {profileEdit,storedProfile,normalizeProfilePhoto,ProfileInvalid,PROFILE_PHOTO_BYTES} from "../src/lib/profile-core.ts";
const edit={revision:0,name:"Ana",phone:"",photoAction:"keep",photo:null};
test("profile fields preserve minimum data and reject actor or email edits and invalid phone",()=>{
 assert.deepEqual(profileEdit({...edit,name:" Ana  ",phone:" +52 (442) 123-4567 "}),{...edit,name:"Ana",phone:"+52 (442) 123-4567"});
 assert.equal(profileEdit({...edit,name:"Jose\u0301"}).name,"Jos\u00e9");
 assert.deepEqual(storedProfile({name:"",phone:"",photo:null}),{name:"",phone:"",photo:null});
 for(const x of [{...edit,accountKey:"student-foreign"},{...edit,email:"new@example.test"},{...edit,username:"other"},{...edit,phone:"call me"},{...edit,phone:"123"},{...edit,phone:"12+3456"},{...edit,name:"Ana\nB"},{...edit,name:"A".repeat(121)},{...edit,revision:-1},{...edit,revision:2.5},{...edit,photoAction:["keep"]},{...edit,photoAction:"remove",photo:"extra"},{...edit,photoAction:"replace",photo:null},null])assert.throws(()=>profileEdit(x),ProfileInvalid);
 assert.throws(()=>storedProfile({name:" Ana ",phone:"",photo:null}),ProfileInvalid);
 assert.throws(()=>storedProfile({name:"Ana",phone:"",photo:"data:image/svg+xml;base64,AAAA"}),ProfileInvalid);
});
test("profile photo is decoded, bounded, re-encoded and stripped of metadata; fake formats fail closed",async()=>{
 const {default:sharp}=await import("sharp");
 const source=await sharp({create:{width:600,height:300,channels:3,background:"#142B45"}}).jpeg().withMetadata({orientation:6}).toBuffer();
 const original=await sharp(source).metadata();assert.ok(original.exif);
 const result=await normalizeProfilePhoto("data:image/jpeg;base64,"+source.toString("base64"));
 const data=Buffer.from(result.split(",")[1],"base64"),meta=await sharp(data).metadata();
 assert.equal(meta.format,"jpeg");assert.equal(meta.width,128);assert.equal(meta.height,256);assert.equal(meta.exif,undefined);assert.equal(meta.icc,undefined);assert.ok(data.length<=PROFILE_PHOTO_BYTES);
 assert.equal(storedProfile({name:"Ana",phone:"",photo:result}).photo,result);
 const png=await sharp({create:{width:32,height:32,channels:4,background:"#ff000080"}}).png().toBuffer();
 const converted=await normalizeProfilePhoto("data:image/png;base64,"+png.toString("base64"));assert.equal((await sharp(Buffer.from(converted.split(",")[1],"base64")).metadata()).format,"jpeg");
 for(const invalid of ["data:image/png;base64,"+source.toString("base64"),"data:image/jpeg;base64,"+Buffer.from("not a photo").toString("base64"),"data:image/svg+xml;base64,AAAA","data:image/jpeg;base64,abcd=","data:image/jpeg;base64,"+Buffer.alloc(2*1024*1024+1).toString("base64")])await assert.rejects(normalizeProfilePhoto(invalid),ProfileInvalid);
 const large=await sharp({create:{width:4001,height:4001,channels:3,background:"white"}}).png().toBuffer();await assert.rejects(normalizeProfilePhoto("data:image/png;base64,"+large.toString("base64")),ProfileInvalid);
});
