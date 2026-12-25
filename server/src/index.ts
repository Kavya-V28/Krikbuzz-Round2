import {createServer} from 'node:http'
import {api} from './api.js'
import {createHub} from './hub.js'
import {cfg,log} from './config.js'
import {migrate,pool} from './db.js'
import {jobs} from './jobs.js'
import {tick} from './simulator.js'
export async function launch(){
 await migrate()
 const hub=createHub(),server=createServer(api(hub))
 await hub.attach(server)
 let active=false
 async function simulate(){
 if(active)return
 active=true
 try{if(await tick())hub.notify()}catch{log('simulation_retry')}finally{active=false}
 }
 const enabled=cfg.SIMULATOR_ENABLED==='true'
 if(enabled)await simulate()
 const timer=enabled?setInterval(simulate,Math.min(150,cfg.SIMULATION_INTERVAL_MS)):null
 const stopJobs=jobs(hub.notify)
 await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(cfg.PORT,cfg.HOST,()=>resolve())})
 log('listening',{port:cfg.PORT})
 return async()=>{if(timer)clearInterval(timer);stopJobs();await hub.close();await new Promise<void>(resolve=>server.close(()=>resolve()));await pool.end()}
}
const stop=await launch().catch(e=>{log('startup_failed',{code:e.code??'configuration'});process.exit(1)})
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{setTimeout(()=>process.exit(1),15000).unref();await stop();process.exit(0)})