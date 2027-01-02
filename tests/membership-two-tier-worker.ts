import { env } from 'cloudflare:workers';
import { ensureDatabase,getPlanSummary,getMemberBenefitLevel,notifyIndustryCap,getMemberRank } from '../db/data';
import { currentPlan,contractedPlan,type PlanState } from '../app/entitlements';
import { membershipBenefitLevel,membershipLabel,LEGACY_BENEFIT_CUTOFF } from '../app/membership-perks';
import { photoLimit,descriptionLimit,notifyIndustryLimit,canExtendRequest,canPostVideo,canFilterByBudget,adDiscountRate } from '../app/rank-perks';
import { adSlotTotalYen,adDailyYen,yearlyYen,planCatalog } from '../app/plan-catalog';
import { adsFreeNow } from '../app/campaign';

export default {async fetch(){
 const checks:string[]=[];const ok=(condition:unknown,label:string)=>{if(!condition)throw new Error(label);checks.push(label)};
 const end=new Date('2027-03-01T00:00:00Z'),campaignEnd=new Date('2027-03-01T00:00:00+09:00'),during=new Date('2027-02-28T23:59:59+09:00');
 const free:PlanState={plan:'free',planPeriodEnd:'',campaignPlan:'standard',campaignPeriodEnd:'2027-02-28'};
 const states:[string,PlanState,Date,number,boolean,number,string][]=[
 ['free-campaign',free,during,0,false,3,'無料会員'],['free-expired',free,end,0,false,1,'無料会員'],
 ['paid',{...free,plan:'standard',planPeriodEnd:'2027-04-01'},end,0,false,3,'有料会員'],
 ['paid-expired',{...free,plan:'standard',planPeriodEnd:'2027-02-28'},end,0,false,1,'無料会員'],
 ['invite-bonus',{...free,bonusPlan:'standard',bonusPeriodEnd:'2027-04-01'},end,0,false,3,'無料会員'],
 ['bonus-expired',{...free,bonusPlan:'standard',bonusPeriodEnd:'2027-02-28'},end,0,false,1,'無料会員'],
 ['legacy-gold',free,end,10,false,2,'無料会員'],['legacy-platinum',free,end,30,false,3,'無料会員'],['legacy-diamond',free,end,50,false,3,'無料会員'],['admin',free,end,0,true,4,'無料会員']];
 for(const [name,state,now,legacy,admin,want,label] of states){const level=membershipBenefitLevel(currentPlan(state,now),legacy,admin);ok(level===want&&membershipLabel(contractedPlan(state,now),admin)===label,name+' contract and gates');ok(photoLimit(level)===(level>=3?5:1)&&descriptionLimit(level)===(level>=2?20000:600)&&notifyIndustryLimit(level)===(level>=2?10:6)&&canExtendRequest(level)===(level>=2)&&canPostVideo(level)===(level>=3)&&canFilterByBudget(level)===(level>=3),name+' six benefits');ok(adDiscountRate(level)===0&&adSlotTotalYen('banner',4,.3)===adDailyYen('banner')*4&&adSlotTotalYen('list',4,.1)===adDailyYen('list')*4,name+' no ad discount')}
 ok(adsFreeNow(during)&&!adsFreeNow(campaignEnd),'campaign ends at JST midnight; ads remain free during it');ok(planCatalog.standard.monthlyYen===1200&&yearlyYen('standard')===11520,'unchanged prices');
 await ensureDatabase();
 const insert=async(id:string,plan='free',planEnd='',bonus='free',bonusEnd='',parent='',created=LEGACY_BENEFIT_CUTOFF)=>env.DB.prepare(`INSERT INTO members(id,email,display_name,created_at,plan,plan_period_end,bonus_plan,bonus_period_end,invited_by) VALUES(?,?,?,?,?,?,?,?,?)`).bind(id,id+'@fixture.test',id,created,plan,planEnd,bonus,bonusEnd,parent).run();
 await insert('free');await insert('paid','standard','2099-12-31');await insert('expired','standard','2026-01-01');await insert('bonus','free','','standard','2099-12-31');await insert('admin');await insert('legacy');await insert('future');
 for(let i=0;i<10;i++){await insert('legacy-'+i,'free','','free','','legacy','2027-01-02T13:50:59.000Z');await insert('future-'+i,'free','','free','','future','2027-01-02T13:51:01.000Z')}
 const before=await env.DB.prepare('SELECT id,plan,plan_period_end,bonus_plan,bonus_period_end,invited_by FROM members ORDER BY id').all();
 for(const id of ['free','paid','expired','bonus','admin','legacy','future']){const summary=await getPlanSummary(id);const level=await getMemberBenefitLevel(id);const expected=id==='admin'?4:summary.activePlan==='standard'?3:id==='legacy'?2:1;ok(level===expected&&await notifyIndustryCap(id)===notifyIndustryLimit(expected),id+' actual D1 feature gate');ok(summary.contracted===(id==='paid'?'standard':'free'),id+' actual contract not temporary');ok(summary.adminPlan===(id==='admin'),id+' correct admin flag')}
 ok((await getMemberRank('legacy')).level===2&&(await getMemberRank('future')).level===1,'old public API frozen legacy rank remains compatible');
 const after=await env.DB.prepare('SELECT id,plan,plan_period_end,bonus_plan,bonus_period_end,invited_by FROM members ORDER BY id').all();ok(JSON.stringify(before.results)===JSON.stringify(after.results),'no contract or invite writes');
 return Response.json({checks});
}};
