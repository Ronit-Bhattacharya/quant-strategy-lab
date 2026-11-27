import {registerSiteAction} from './capabilities';
import {fetchValidatedMarketData, type MarketDataRequest} from './market-data';

let registered = false;

export function registerMarketDataSiteAction() {
  if (registered) return;
  registerSiteAction({
    name: 'get_market_data',
    purpose: 'Fetch and validate real historical market bars from a registered provider.',
    effect: 'read',
    requiresConfirmation: false,
    inputSchema: {
      type: 'object',
      required: ['providerId','request'],
      properties: {
        providerId: {type:'string'},
        request: {
          type:'object',
          required:['instruments','startDate','endDate','frequency','fields','adjustment'],
          properties:{
            instruments:{type:'array',items:{type:'object',required:['symbol','exchange','currency'],properties:{symbol:{type:'string'},exchange:{type:'string'},currency:{type:'string'},providerSymbol:{type:'string'}}}},
            startDate:{type:'string'}, endDate:{type:'string'}, frequency:{enum:['daily']},
            fields:{type:'array',items:{enum:['open','high','low','close','adjusted_close','volume']}},
            adjustment:{enum:['raw','split_adjusted','total_return_adjusted']}
          }
        }
      }
    },
    outputSchema:{type:'object',required:['response','issues']},
    handler: async (args:{providerId:string;request:MarketDataRequest}) => fetchValidatedMarketData(args.providerId,args.request),
  });
  registered = true;
}
