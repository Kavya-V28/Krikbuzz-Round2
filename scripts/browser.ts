import './isolated.js'
const {migrate,seed}=await import('../server/src/db.js')
await migrate();await seed()
await import('../server/src/index.js')