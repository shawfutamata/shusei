/* eslint-disable @typescript-eslint/no-require-imports -- Offline CommonJS UI fixture, no real data or network. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const React=require('react'),RN=require('react-native-web'),{renderToStaticMarkup}=require('react-dom/server');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src');
const read=(file)=>fs.readFileSync(path.join(src,file),'utf8');
let state,personId='owner',isMemberRender=false,fixtureProfile,isMessageRender=false;
const h=React.createElement;
const empty=()=>null,noop=()=>{},fail=()=>{throw Error('offline test: unexpected network call');};
const routing={router:{push:noop,replace:noop,back:noop,canGoBack:()=>true},useFocusEffect:noop,useLocalSearchParams:()=>({id:personId})};
const fakeBoard=()=>({stats:state,requests:[],favoriteIds:[],dashboardHref:'',preferences:null,preferencesError:'',refresh:fail,refreshIfStale:fail,threads:isMessageRender?[{key:'dm:fixture-member',kind:'dm',chatId:'dm:fixture-member',partnerId:'fixture-member',partnerName:'架空の相手',partnerCompany:'架空会社',lastBody:'架空の会話本文',lastAt:'2027-01-02T00:00:00Z',unread:1,locked:false,title:''}]:[]});
const icons={Ionicons:({name,size=20,color='#1478d6'})=>h(RN.Text,{style:{fontSize:size,color},'aria-hidden':true},name==='chevron-back'?'‹':name==='chevron-forward'?'›':name==='settings-outline'?'⚙':'◇')};
const mockNative={...RN,RefreshControl:({children})=>children??null,useWindowDimensions:()=>({width:390,height:844,fontScale:1,scale:1}),Platform:{...RN.Platform,OS:'ios'}};
const mockReact={...React,useState:initial=>React.useState(isMemberRender&&initial===null?fixtureProfile:initial)};
const mockGesture={};for(const key of ['enabled','activeOffsetX','failOffsetY','onStart','onUpdate','onEnd','onFinalize'])mockGesture[key]=()=>mockGesture;
const mockModules={
 'react':mockReact,'react/jsx-runtime':require('react/jsx-runtime'),'react-native':mockNative,
 'expo-secure-store':{getItemAsync:fail,setItemAsync:fail},'react-native-gesture-handler':{Gesture:{Pan:()=>mockGesture},GestureDetector:({children})=>children,GestureHandlerRootView:RN.View},'react-native-reanimated':{default:{View:RN.View},__esModule:true,cancelAnimation:noop,Easing:{cubic:noop,out:()=>noop},ReduceMotion:{System:0},runOnJS:f=>f,useAnimatedStyle:f=>f(),useSharedValue:value=>({get:()=>value,set:noop}),withTiming:v=>v},
 'expo-router':routing,'@expo/vector-icons':icons,'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0,left:0,right:0})},
 'react-native-svg':{__esModule:true,default:({children,...props})=>h('svg',props,children),Path:props=>h('path',props)},'expo-image':{Image:empty},'expo-web-browser':{openBrowserAsync:fail},'expo-clipboard':{setStringAsync:fail},
 '@/lib/board-store':{useBoard:fakeBoard},'@/lib/auth':{useAuth:()=>({user:{userId:'owner',email:'fixture@example.test'},membership:{canUseApp:true},loading:false})},
 '@/lib/api':{memberApi:{profile:fail},safetyApi:{block:fail},apiBaseUrl:'',lineApi:{load:fail},inviteApi:{load:fail}},
 '@/lib/ad-sheet':{useAdSheet:()=>({openAdSheet:noop})},'@/lib/social':{socialApi:{act:fail}},
 '@/lib/notifications':{},'@/lib/follow-notifications':{},'@/components/remote-image':{RemoteImage:empty},
 '@/components/member-report-sheet':{MemberReportSheet:empty},'@/components/mobile-line-settings':{MobileLineSettings:empty},
 '@/components/tutorial-modal':{TutorialModal:empty},'@/components/cards':{HomeRequestCard:empty},
 '@/components/profile-background':{ProfileBackground:empty},'@/components/social-feed':{SocialList:()=>h(RN.Text,{},'架空の活動ブログ'),ProfileListThumb:empty},
 '@/assets/mark.png':'',
};
const modules=new Map();
function evaluate(file){
  if(modules.has(file))return modules.get(file);
  const source=ts.transpileModule(read(file),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const mod={exports:{}};modules.set(file,mod.exports);
  function resolve(name){
    if(Object.prototype.hasOwnProperty.call(mockModules,name))return mockModules[name];
    const base=name.startsWith('@/')?name.slice(2):name.startsWith('.')?path.join(path.dirname(file),name):null;
    if(base){for(const ext of ['.ts','.tsx'])if(fs.existsSync(path.join(src,base+ext)))return evaluate(base+ext);}
    throw Error('Unexpected dependency: '+name+' from '+file);
  }
  new Function('exports','require','module',source)(mod.exports,resolve,mod);
  modules.set(file,mod.exports);return mod.exports;
}
const {contractedMembershipLabel,membershipFeatures,membershipNotices,membershipBenefits}=evaluate('lib/membership-plan.ts');
const base={memberId:'owner',memberNo:123,displayName:'架空会員',company:'サンプル株式会社',contractedPlan:'free',plan:'free',paid:false,adminPlan:false,level:1,bonusPlan:'free',bonusPeriodEnd:'',campaignPlan:false,campaignUntil:'',planPeriodEnd:'',requestsThisMonth:2,requestLimit:-1,rank:'SILVER'};
const cases={
 free:base,
 paid:{...base,contractedPlan:'standard',plan:'standard',paid:true,level:3,planPeriodEnd:'2027-04-30'},
 campaign:{...base,plan:'standard',paid:true,level:3,campaignPlan:true,campaignUntil:'2027-02-28'},
 bonus:{...base,plan:'standard',paid:true,level:3,bonusPlan:'standard',bonusPeriodEnd:'2027-03-31'},
 admin:{...base,contractedPlan:'standard',plan:'standard',paid:true,adminPlan:true,level:4},
 legacyGold:{...base,level:2,rank:'GOLD'},
 legacyMedia:{...base,level:3,rank:'PLATINUM'},
};
for(const [key,value] of Object.entries(cases)){
 const f=membershipFeatures(value);
 assert.equal(contractedMembershipLabel(value),key==='paid'?'有料会員':'無料会員');
 assert.equal(f.descriptionLimit,value.level>=2?20000:600);
 assert.equal(f.recommendedIndustryLimit,value.level>=2?10:6);
 assert.equal(f.photoLimit,value.level>=3?5:1);
 assert.equal(f.canExtend,value.level>=2);
 assert.equal(f.canPostVideo,value.level>=3);
 assert.equal(f.canFilterBudget,value.level>=3);
 assert.equal(f.canSelfOffer,value.paid);
 assert.equal(f.canReadOffers,value.paid);
 assert.equal(f.newChatsUnlimited,value.paid);
}
assert.match(membershipNotices(cases.campaign).join(''),/2027年2月28日/);
assert.match(membershipNotices(cases.bonus).join(''),/2027年3月31日/);
assert.match(membershipNotices(cases.admin).join(''),/運営による利用許可/);
assert.match(membershipNotices(cases.legacyGold).join(''),/以前に獲得/);
assert.equal(membershipNotices(cases.free).length,0);
assert.equal(membershipBenefits.length,9);
assert.ok(!JSON.stringify(membershipBenefits).includes('広告割引'));
const Plan=evaluate('app/plan.tsx').default,Settings=evaluate('app/settings.tsx').default,Member=evaluate('app/member/[id].tsx').default;
const preview=process.env.MEMBERSHIP_PREVIEW;
function persist(name,markup){
 if(!preview)return;
 fs.mkdirSync(preview,{recursive:true});
 fs.writeFileSync(path.join(preview,name+'.html'),`<!doctype html><html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>${RN.StyleSheet.getSheet().textContent} html,body,#root{margin:0;width:100%;height:100%;font-family:Arial,'Noto Sans',sans-serif} #root{display:flex;flex-direction:column} body{background:#f5f8fd}</style></head><body><div id="root">${markup}</div></body></html>`);
}
for(const [key,value] of Object.entries(cases)){
 state=value;
 const html=renderToStaticMarkup(h(Plan));
 assert.match(html,/会員プラン・特典/);
 assert.match(html,/現在の契約/);
 assert.match(html,/募集の延長/);
 assert.match(html,/20,000文字/);
 assert.match(html,/5枚/);
 assert.ok(!/ランク|ステータスカード|SILVER|GOLD|PLATINUM|DIAMOND|広告割引|¥|月額|購入する/.test(html));
 assert.match(html,new RegExp(contractedMembershipLabel(value)));
 if(['free','paid','campaign','admin'].includes(key))persist('plan-'+key,html);
}
state=cases.campaign;
const settings=renderToStaticMarkup(h(Settings));assert.match(settings,/会員プラン・特典/);assert.match(settings,/無料会員/);assert.ok(!/ランク|ステータスカード/.test(settings));persist('settings-campaign',settings);
for(const id of ['owner','other']){
 personId=id;isMemberRender=true;
 fixtureProfile={id,displayName:id==='owner'?'架空会員':'架空担当者',company:'サンプル株式会社',positionTitle:'',facebookUrl:'',companyPr:'架空企業の活動を紹介します。',industries:['IT・システム'],businessArea:'東京都',followingCount:1,followerCount:2,postCount:3,following:false,rank:'GOLD',level:2,requests:[],design:{preset:'blue',theme:'blue'}};
 const html=renderToStaticMarkup(h(Member,{selfTab:id==='owner'}));isMemberRender=false;
 assert.ok(!/ランク|ステータスカード|SILVER|GOLD|PLATINUM|DIAMOND/.test(html));
 if(id==='owner')assert.match(html,/無料会員/);else assert.ok(!/無料会員|有料会員/.test(html));
 assert.match(html,/ブログ/);
 assert.ok(!/事業情報・その他/.test(html));if(id==='owner'){assert.ok(!/通報・ブロック/.test(html));assert.match(html,/会員メニュー/);assert.match(html,/設定/);assert.match(html,/仲間を招待/);}
 else{assert.match(html,/通報・ブロック/);assert.ok(!/会員メニュー|aria-label="設定"|仲間を招待/.test(html));assert.match(html,/フォローする/);assert.match(html,/メッセージ/);}
 persist('profile-'+id,html);
}
console.log('PASS native membership: 7 contract/temporary/legacy branches, benefit availability, plan/settings/profile render and privacy, no billing CTA or obsolete rank UI');

const Messages=evaluate('app/(tabs)/messages.tsx').default;isMessageRender=true;const dm=renderToStaticMarkup(h(Messages));isMessageRender=false;assert.match(dm,/メッセージを検索/);assert.match(dm,/未読/);assert.match(dm,/すべて/);assert.match(dm,/架空の会話本文/);assert.match(dm,/架空の相手さんとの会話/);assert.ok(!/新規メッセージ|create-outline/.test(dm));persist('messages-no-new-button',dm);console.log('PASS native messages: new entry hidden, existing message, search and unread controls retained');

const {profileBackdrop,profilePresets,defaultProfileDesign}=evaluate('constants/profile-design.ts');
const customCover='/api/profile/design/image/fixture-member/cover?v=xyz',customBackground='/api/profile/design/image/fixture-member/background?v=xyz';
for(const preset of profilePresets)assert.deepEqual(profileBackdrop({...defaultProfileDesign,preset:preset.id,coverUrl:customCover,backgroundUrl:customBackground}),{kind:'preset',path:'/profile-design/presets/'+preset.id+'.svg'});
assert.deepEqual(profileBackdrop({...defaultProfileDesign,preset:'custom',coverUrl:customCover,backgroundUrl:customBackground}),{kind:'member',path:customBackground});
assert.deepEqual(profileBackdrop({...defaultProfileDesign,preset:'custom',coverUrl:customCover}),{kind:'member',path:customCover});
assert.deepEqual(profileBackdrop({...defaultProfileDesign,preset:'custom',coverUrl:'https://evil.invalid/cover.jpg'}),{kind:'preset',path:'/profile-design/presets/blue.svg'});
assert.ok(!/form.append\('remove(?:Cover|Background)'/.test(read('app/profile-design.tsx')));
assert.match(read('app/member/[id].tsx'),/cover:\{height:176/);assert.match(read('app/member/[id].tsx'),/avatarOverlap:\{width:116,height:116/);
console.log('PASS native profile 16 presets, custom image precedence/legacy cover fallback, no implicit image deletion, protected URL and geometry');

assert.match(read('app/member/[id].tsx'),/tile.label==='ブログ管理'\?<Svg width=\{27\} height=\{27\}/);
