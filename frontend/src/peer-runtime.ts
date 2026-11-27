import type {NetworkDefinition} from './runtime';
export type PeerPolicy={allowedOrigins:string[];maxDepth:number;maxHops:number};
export type PeerConsent={origin:string;network:string;purpose:string;allowed:boolean;sessionOnly:true};
export type PrivateContext=Record<string,unknown>;
export class PeerRuntime{
 private consents=new Map<string,PeerConsent>();private active=new Set<string>();
 constructor(private policy:PeerPolicy,private ask:(x:Omit<PeerConsent,'allowed'|'sessionOnly'>)=>Promise<boolean>){ }
 private key(origin:string,network:string){return `${origin}::${network}`}
 filterPrivateContext(ctx:PrivateContext,allow:string[]=[]){return Object.fromEntries(Object.entries(ctx).filter(([k])=>allow.includes(k)&&!/(key|token|secret|credential|capital|portfolio)/i.test(k)))}
 async load(peerUrl:string,purpose:string,depth=1,hops=1):Promise<{network:NetworkDefinition;origin:string;name:string}>{
  const u=new URL(peerUrl);if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))throw new Error('Peer must use HTTPS outside local development.');
  if(this.policy.allowedOrigins.length&&!this.policy.allowedOrigins.includes(u.origin))throw new Error(`Peer origin denied: ${u.origin}`);if(depth>this.policy.maxDepth||hops>this.policy.maxHops)throw new Error('Peer composition budget exceeded.');
  const name=u.pathname.split('/').filter(Boolean).at(-1);if(!name)throw new Error('Peer URL must end with exact network name.');const key=this.key(u.origin,name);if(this.active.has(key))throw new Error('Peer composition cycle detected.');
  let consent=this.consents.get(key);if(!consent){const allowed=await this.ask({origin:u.origin,network:name,purpose});consent={origin:u.origin,network:name,purpose,allowed,sessionOnly:true};this.consents.set(key,consent)}if(!consent.allowed)throw new Error('User denied peer contact.');
  this.active.add(key);try{const base=new URL('./',peerUrl.endsWith('/')?peerUrl:`${peerUrl}/`);base.pathname=base.pathname.replace(`${name}/`,'');const manifestUrl=new URL('agent-manifest.json',base);const manifest=await fetch(manifestUrl,{credentials:'omit'}).then(r=>{if(!r.ok)throw new Error(`Peer manifest HTTP ${r.status}`);return r.json()});const entry=manifest.networks?.find((n:any)=>n.name===name);if(!entry)throw new Error(`Exact peer network '${name}' not found.`);const network=await fetch(new URL(entry.hocon,base),{credentials:'omit'}).then(r=>{if(!r.ok)throw new Error(`Peer network HTTP ${r.status}`);return r.json()});return{network,origin:u.origin,name};}finally{this.active.delete(key)}
 }
}
