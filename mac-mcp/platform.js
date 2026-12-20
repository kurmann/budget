// JavaScriptCore provides ECMAScript. These three adapters use Swift for UTF-8,
// base64 and SHA-256, including binary files without a JSON array of octets.
globalThis.TextEncoder = class {
  encode(text='') { return unpack(nativeEncode(String(text))); }
};
globalThis.TextDecoder = class {
  constructor(_,options){this.fatal=!!options?.fatal}
  decode(bytes){
    const value=nativeDecode(pack(bytes),this.fatal);
    if(value==null) throw Error('UTF-8');
    return value;
  }
};
function unpack(value){
  const raw=nativeUnpack(value);
  if(raw==null) throw Error('Base64');
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++) bytes[i]=raw.charCodeAt(i);
  return bytes;
}
function pack(bytes){
  const pieces=[];
  for(let i=0;i<bytes.length;i+=8192) pieces.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
  return nativePack(pieces.join(''));
}
globalThis.crypto={subtle:{digest:async (_,bytes)=>unpack(nativeHash(pack(bytes))).buffer}};
export {pack,unpack};
