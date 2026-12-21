import test from 'node:test'
import {readFileSync} from 'node:fs'
import {database} from './db.mjs'
test('RLS, roles, marking and replay',async()=>{
 const db=await database()
 try {await db.exec('begin;'+readFileSync('tests/roles.sql','utf8')+'rollback;')}finally{await db.close()}
})
