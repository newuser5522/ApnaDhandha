export type ModuleDefinition={key:string;name:string;description:string;group:"Core"|"Business"|"Growth";dependencies:string[];defaultEnabled:boolean};
export const moduleCatalog:ModuleDefinition[]=[
{key:"dashboard",name:"Dashboard",description:"Your business at a glance",group:"Core",dependencies:[],defaultEnabled:true},
{key:"customers",name:"Customers & suppliers",description:"Manage business relationships",group:"Core",dependencies:[],defaultEnabled:true},
{key:"products",name:"Products & services",description:"Items, SKUs, units and pricing",group:"Core",dependencies:[],defaultEnabled:true},
{key:"inventory",name:"Inventory",description:"Stock, warehouses and transfers",group:"Business",dependencies:["products"],defaultEnabled:true},
{key:"sales",name:"Sales",description:"Quotations, orders and invoices",group:"Business",dependencies:["customers","products"],defaultEnabled:true},
{key:"purchases",name:"Purchases",description:"Purchase orders and supplier bills",group:"Business",dependencies:["customers","products"],defaultEnabled:true},
{key:"finance",name:"Finance",description:"Payments, expenses and accounts",group:"Business",dependencies:["sales"],defaultEnabled:true},
{key:"crm",name:"CRM",description:"Leads, opportunities and follow-ups",group:"Growth",dependencies:["customers"],defaultEnabled:false},
{key:"pos",name:"Point of sale",description:"Fast counter billing and receipts",group:"Growth",dependencies:["sales","inventory"],defaultEnabled:false},
{key:"hr",name:"HR & payroll",description:"People, attendance and payroll",group:"Growth",dependencies:["finance"],defaultEnabled:false},
{key:"projects",name:"Projects",description:"Tasks, time and delivery",group:"Growth",dependencies:["customers"],defaultEnabled:false},
{key:"manufacturing",name:"Manufacturing",description:"Bills of materials and production",group:"Growth",dependencies:["inventory"],defaultEnabled:false},
{key:"reports",name:"Reports & analytics",description:"Business performance insights",group:"Growth",dependencies:["finance"],defaultEnabled:false}];
export const defaultModules=Object.fromEntries(moduleCatalog.map(m=>[m.key,m.defaultEnabled])) as Record<string,boolean>;