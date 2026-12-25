import {advance,start} from '../server/src/game.js'
import {comment,moderate,recap} from '../server/src/ai.js'
const b=advance(start('demo',5),6)
const line=await comment(b),friendly=await moderate('Great shot today!'),summary=await recap(b.state)
console.log({line,friendly,summary})
if(!line||!friendly||!summary.ai)process.exitCode=1