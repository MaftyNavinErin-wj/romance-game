'use strict';
const suites=["r10-formation","r16-elite-formation"];
exports.run=async launch=>{
  for(const suite of suites){
    await require('../tests/audit/full/'+suite+'.cjs').run((id,options)=>launch(id,{...options,templateEvents:true}));
  }
};
