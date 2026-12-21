// Small scientific calculator; deliberately parses maths instead of evaluating JavaScript.
export function calculate(input){
 const str=String(input).trim().replace(/π/g,'pi').replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
 if(str.length>100)throw Error('Expression too long.');
 const tokens=str.match(/\d+(?:\.\d*)?|\.\d+|sqrt|sin|cos|tan|pi|[()+\-*/^]/g)||[];
 if(tokens.join('')!==str.replace(/\s+/g,''))throw Error('Use numbers and math symbols only.');
 let i=0;
 const atom=()=>{const t=tokens[i++];if(t==='('){const v=add();if(tokens[i++]!==')')throw Error('Missing )');return v;}
 if(['sin','cos','tan','sqrt'].includes(t)){if(tokens[i++]!=='(')throw Error('Use function parentheses');const v=add();if(tokens[i++]!==')')throw Error('Missing )');return t==='sqrt'?Math.sqrt(v):Math[t](v*Math.PI/180);}
 if(t==='pi')return Math.PI;if(t&&/^\d|^\./.test(t))return Number(t);throw Error('Expected a number.');};
 const power=()=>{const a=atom();return tokens[i]==='^'?(i++,a**unary()):a;};
 const unary=()=>tokens[i]==='-'?(i++,-unary()):tokens[i]==='+'?(i++,unary()):power();
 const mul=()=>{let a=unary();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],b=unary();a=op==='*'?a*b:a/b;}return a;};
 const add=()=>{let a=mul();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],b=mul();a=op==='+'?a+b:a-b;}return a;};
 const v=add();if(i!==tokens.length||!Number.isFinite(v))throw Error('Undefined or invalid result.');
 return Number(v.toPrecision(12)).toString();
}
