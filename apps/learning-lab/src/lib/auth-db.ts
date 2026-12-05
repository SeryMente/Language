import {Pool} from "pg";
let pool:Pool|undefined;
let configuredUrl:string|undefined;
export function createAuthPool(url:string,test=false){
 const parsed=new URL(url);
 if(!["postgres:","postgresql:"].includes(parsed.protocol)||!parsed.username||!parsed.password||!parsed.pathname.slice(1)||parsed.hash)throw Error("Invalid auth database configuration");
 const loopback=["127.0.0.1","localhost"].includes(parsed.hostname);
 if(test){if(!loopback||parsed.pathname!=="/abdf_auth_fixture")throw Error("Invalid isolated database");}
 else{
  if(loopback||parsed.searchParams.get("sslmode")!=="verify-full"||parsed.searchParams.has("sslcert")||parsed.searchParams.has("sslkey")||parsed.searchParams.has("sslrootcert"))throw Error("Auth database must use verified TLS");
 }
 const result=new Pool({connectionString:url,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:7000,query_timeout:9000,allowExitOnIdle:true});
 result.on("error",()=>console.warn("ABDF_AUTH_DB_IDLE_CONNECTION_LOST"));
 return result;
}
export function authPool(){
 const url=process.env.ABDF_AUTH_DATABASE_URL;
 if(!url)throw Error("Missing auth database configuration");
 if(pool&&configuredUrl!==url)throw Error("Auth database configuration changed");
 if(!pool){pool=createAuthPool(url,process.env.ABDF_AUTH_TEST_DATABASE==="1");configuredUrl=url;}
 return pool;
}
