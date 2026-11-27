import {registerSiteAction} from './capabilities';
import {runWalkForwardBacktest,type BacktestInput} from './backtest-engine';
let registered=false;
export function registerBacktestSiteAction(){if(registered)return;registerSiteAction({name:'run_backtest',purpose:'Run an approved strategy through the deterministic walk-forward portfolio engine.',effect:'compute',requiresConfirmation:false,inputSchema:{type:'object',required:['strategy','marketData'],properties:{strategy:{type:'object'},marketData:{type:'object'},universeSnapshots:{type:'array'},riskFreeRate:{type:'number'}}},outputSchema:{type:'object',required:['status','nav','rebalances','signals','issues','assumptions']},handler:(args:BacktestInput)=>runWalkForwardBacktest(args)});registered=true}
