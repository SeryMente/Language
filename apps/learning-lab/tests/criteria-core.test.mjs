import test from "node:test";
import assert from "node:assert/strict";
import { CRITERION_PROPOSALS, snapshotCriteria, versionCriteria, measureReviewedOpportunities } from "../src/lib/criteria-core.ts";
const criterion={id:"c1",...CRITERION_PROPOSALS[0].criterion};
test("versions preserve historical definitions and ignore client revisions",()=>{
  const a=versionCriteria([],[],[{...criterion,revision:99}]);
  assert.equal(a.criteria[0].revision,1);
  const b=versionCriteria(a.criteria,a.criterionHistory,[{...criterion,title:"Edited",revision:99}]);
  assert.equal(b.criteria[0].revision,2);
  assert.equal(b.criterionHistory[0].title,criterion.title);
  const c=versionCriteria(b.criteria,b.criterionHistory,[{...b.criteria[0],revision:88}]);
  assert.equal(c.criteria[0].revision,2);
  assert.equal(c.criterionHistory.length,2);
  assert.throws(()=>snapshotCriteria([criterion,criterion]));
  assert.equal(versionCriteria(c.criteria,c.criterionHistory,[]).criterionHistory.length,2);
});
const input={criterion,sessionId:"s1",comparableGroup:"task-a",speakerReviewed:true,coverageComplete:true,coverageReviewedBy:"reviewer",segments:[{id:"a",speaker:"student",text:"one two three",start:0,end:1}],opportunities:[]};
const op=(id,startChar,endChar,quote,outcome)=>({id,criterionId:"c1",criterionRevision:1,segmentId:"a",startChar,endChar,quote,outcome,reviewedBy:"reviewer"});
test("reviewed coverage yields explicit numerator, denominator and exclusions",()=>{
  const opportunities=[op("1",0,3,"one","correct"),op("2",4,7,"two","error"),op("3",8,13,"three","unassessable")];
  const r=measureReviewedOpportunities({...input,opportunities});
  assert.equal(r.status,"measured");assert.equal(r.numerator,1);assert.equal(r.denominator,2);assert.equal(r.rate,0.5);assert.equal(r.unassessable,1);
  assert.equal(measureReviewedOpportunities({...input,coverageComplete:false,opportunities}).rate,null);
  assert.equal(measureReviewedOpportunities({...input,coverageReviewedBy:"",opportunities}).rate,null);
  assert.equal(measureReviewedOpportunities(input).rate,null);
});
test("rejects fabricated, duplicated, wrong-version and non-student evidence",()=>{
  const o=op("1",0,3,"one","correct");
  for(const opportunities of [[o,{...o,id:"2"}],[{...o,quote:"invented"}],[{...o,criterionRevision:2}],[{...o,reviewedBy:""}]]) assert.throws(()=>measureReviewedOpportunities({...input,opportunities}));
  assert.throws(()=>measureReviewedOpportunities({...input,segments:[{...input.segments[0],speaker:"unknown"}],opportunities:[o]}));
});
test("audio and rubric proposals are not scored from transcript",()=>{
  assert.equal(measureReviewedOpportunities({...input,criterion:{id:"c2",...CRITERION_PROPOSALS[2].criterion}}).status,"not-configured");
});
