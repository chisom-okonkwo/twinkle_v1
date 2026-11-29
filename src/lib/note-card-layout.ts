// Whole-line preview budgets, not clipping a tall card after layout.
export function noteCardPreview({title,photo,audio,checks,wide=false}:{title:boolean;photo:boolean;audio:boolean;checks:number;wide?:boolean}) {
 if(wide)return {titleLines:1,bodyLines:checks?1:2,checkLines:Math.min(2,checks)};
 const titleLines=title?(photo?1:2):0;
 const remaining=260-32-titleLines*29-(photo?100:0)-(audio?24:0)-20-(title?8:0)-(audio?8:0)-8;
 const checkLines=Math.min(checks,3,Math.max(0,Math.floor((remaining-23)/31)));
 return {titleLines,bodyLines:Math.max(1,Math.floor((remaining-checkLines*31)/23)),checkLines};
}
