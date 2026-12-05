import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { config } from './config.js';
import { router } from './routes.js';
import { prisma } from './prisma.js';
const app=express();
app.use(cors({origin:[config.FRONTEND_ORIGIN,'http://127.0.0.1:5173']}));
app.use(express.json({limit:'5mb'}));
app.get('/',(_req,res)=>res.json({name:'ReleaseRadar API',health:'/api/health',api:'/api'}));
app.use('/api',router);
app.use((err:Error,_req:Request,res:Response,_next:NextFunction)=>{console.error(err);res.status(500).json({detail:err.message||'Internal server error'});});
const server=app.listen(config.PORT,()=>console.log(`ReleaseRadar API running at http://127.0.0.1:${config.PORT}`));
async function shutdown(){server.close();await prisma.$disconnect();}
process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
