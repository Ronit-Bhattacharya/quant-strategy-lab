import {registerAlphaVantageProvider} from './alpha-vantage-provider';
import {registerMarketDataSiteAction} from './market-data-site-action';

/** Call once after the user provides a market-data key. Do not hard-code keys. */
export function enableAlphaVantageMarketData(apiKey:string){
  registerAlphaVantageProvider({apiKey});
  registerMarketDataSiteAction();
}
