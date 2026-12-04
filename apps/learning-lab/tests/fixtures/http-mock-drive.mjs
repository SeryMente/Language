// Only loaded explicitly by the isolated HTTP test runner.
import {createMockDrive,rootId,studentId} from "./mock-drive.mjs";
import {scryptSync} from "node:crypto";
const realFetch=globalThis.fetch;
const mock=createMockDrive();
const hash=(password,salt)=>"scrypt$"+salt+"$"+scryptSync(password,salt,64).toString("hex");
Object.assign(process.env,{
 VERCEL:"1",GOOGLE_DRIVE_CLIENT_ID:"fixture-client",GOOGLE_DRIVE_CLIENT_SECRET:"fixture-secret",GOOGLE_DRIVE_REFRESH_TOKEN:"fixture-refresh",GOOGLE_DRIVE_FOLDER_ID:rootId,
 APP_SESSION_SECRET:"fixture-only-not-a-real-secret-01234567890123456789",
 AUTH_USERNAME:"fixture-owner",AUTH_PASSWORD_HASH:hash("synthetic-owner-initial-42","1".repeat(32)),AUTH_FORCE_PASSWORD_CHANGE:"1",
 ABDF_STUDENT_ID:studentId,ABDF_STUDENT_USERNAME:"fixture-student",ABDF_STUDENT_PASSWORD_HASH:hash("synthetic-student-initial-42","2".repeat(32)),ABDF_STUDENT_FORCE_PASSWORD_CHANGE:"1",
});
globalThis.fetch=(input,init)=>{
 const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
 if(["oauth2.googleapis.com","www.googleapis.com"].includes(url.hostname))return mock.fetch(input instanceof URL?input.href:input,init);
 if(["127.0.0.1","localhost"].includes(url.hostname))return realFetch(input,init);
 throw new Error("Isolated test blocked external destination.");
};
