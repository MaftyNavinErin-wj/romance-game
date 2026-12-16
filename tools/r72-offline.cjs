'use strict';
// Use with NODE_OPTIONS for local file-based Playwright audits only.
// No external connections from Node or from the game's browser contexts.
const net = require('node:net');
net.Socket.prototype.connect = function () { throw Error('Offline test: socket connection blocked'); };
const { chromium } = require('playwright-core');
const launch = chromium.launch.bind(chromium);
chromium.launch = async (options={}) => {
  const browser = await launch({...options,args:[...(options.args||[]),
    '--disable-background-networking','--disable-component-update','--disable-breakpad',
    '--disable-sync','--disable-domain-reliability','--no-pings','--host-resolver-rules=MAP * ~NOTFOUND']});
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts={}) => {
    const context = await newContext({...opts,offline:true,serviceWorkers:'block'});
    await context.route(/^https?:/i, route=>route.fulfill({status:200,body:'',contentType:'text/css'}));
    return context;
  };
  return browser;
};
