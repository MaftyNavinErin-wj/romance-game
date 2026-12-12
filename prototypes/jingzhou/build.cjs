// node prototypes/jingzhou/build.cjs <output.html> [development terrain]
const fs=require('node:fs'), path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.resolve(root,file),'utf8');
const asset=file=>'data:image/'+path.extname(file).slice(1)+';base64,'+fs.readFileSync(path.resolve(root,file)).toString('base64');
const here=name=>read(path.join(__dirname,name));
let html=read('project_romance_v181.html');
const i=html.lastIndexOf('<script>');
if(!html.slice(i).includes('#corridor'))throw Error('Review entry has changed');
html=html.slice(0,i)+html.slice(html.indexOf('</script>',i)+9);
html=html.replace(/<title>.*?<\/title>/,'<title>荆州 · 苍生问策</title>')
.replace(/<link[^>]*href="https:\/\/fonts[^>]+>/g,'')
.replace('<link rel="stylesheet" href="src/dev/debug.css">',()=>'<style>'+read('src/dev/debug.css')+'</style>')
.replace(/<script src="(src\/[^"]+)"><\/script>/g,(_,file)=>{
  // Omit the hidden legacy map textures from this standalone review build.
  const js=read(file).replace(/'(assets\/maps\/[^']+\.png|prototypes\/(?:corridor|atlas)\/[^']+\.webp)'/g,(_,f)=>"'"+"data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="+"'");
  return '<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>';
});
const plate=process.argv[3]?path.resolve(process.argv[3]):path.join(__dirname,'terrain.webp');
const fragment='<style>'+here('style.css')+'</style>'+here('stage.html')+
  '<script>'+here('borders.js')+'\n'+here('stage.js').replace('@plate',asset(plate)).replace('@units',asset('prototypes/atlas/qinling-figures.webp'))+'</script>';
fs.writeFileSync(process.argv[2],html.replace('</body>',()=>fragment+'\n</body>'));