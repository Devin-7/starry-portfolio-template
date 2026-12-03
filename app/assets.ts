export const asset=(path:string)=>new URL(import.meta.env.BASE_URL+path,document.baseURI).href;
