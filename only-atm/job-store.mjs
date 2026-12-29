// All customer/payment/station records are server-only. Transactions make a claim and state update atomic.
export function jobStore(db) {
  const accounts=db.collection('onlyAtmAccounts'), stations=db.collection('onlyAtmStations'), jobs=db.collection('onlyAtmJobs');
  return {
    async read(id) { return (await jobs.doc(id).get()).data(); },
    async station(id) { return (await stations.doc(id).get()).data(); },
    async atomic(kioskId, jobId, fn) {
      const sr=stations.doc(kioskId), ar=accounts.doc(kioskId), jr=jobId ? jobs.doc(jobId):null;
      return db.runTransaction(async tx=>{
        const account=(await tx.get(ar)).data();
        const station=(await tx.get(sr)).data() ?? {pending:[],current:null,ready:false,colour:false,heartbeat:0,secretHash:null};
        const job=jr ? (await tx.get(jr)).data():null;
        const result=fn({account,station,job});
        if (result.station) tx.set(sr,result.station);
        if (result.job) tx.set(jr,result.job);
        return result.value;
      });
    }
  };
}
