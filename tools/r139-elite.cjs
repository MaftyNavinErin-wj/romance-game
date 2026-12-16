'use strict';
const suites=["r21-player-elite-squad","r72-elite-return","r72-billet"];
exports.run=async launch=>{
  for(const suite of suites){
    await require('../tests/audit/full/'+suite+'.cjs').run((id,options)=>launch(id,{...options,templateEvents:true}));
  }
};
