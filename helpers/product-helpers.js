var db = require('../config/connection')
var collection = require('../config/collections')
var objectId = require('mongodb').ObjectId


module.exports = {
    addProduct:(product, callback)=>{
        return new Promise((resolve, reject)=>{
            db.get().collection(collection.PRODUCT_COLLECTION).insertOne(product).then((data)=>{
                const id = data.insertedId
                if(callback) callback(id)
                resolve(id)
            }).catch(err=>reject(err))
        })
    },
    getAllProducts:()=>{
        return new Promise(async(resolve, reject)=>{
            let products =await db.get().collection(collection.PRODUCT_COLLECTION).find().toArray()
            resolve(products)
        })
    },
    deleteProduct:(prodId)=>{
        return new Promise((resolve,reject)=>{
            try{
                db.get().collection(collection.PRODUCT_COLLECTION).deleteOne({_id: new objectId(prodId)}).then((response)=>{
                    resolve(response)
                }).catch(err=>reject(err))
            }catch(err){
                reject(err)
            }
        })
    },
    getProductDetails:(proId)=>{
        return new Promise((resolve, reject)=>{
            try{
                db.get().collection(collection.PRODUCT_COLLECTION).findOne({_id:new objectId(proId)}).then((product)=>{
                    resolve(product)
                }).catch(err=>reject(err))
            }catch(err){
                reject(err)
            }
        })
    },
    updateProduct:(proId,proDetails)=>{
        return new Promise((resolve, reject)=>{
            try{
                db.get().collection(collection.PRODUCT_COLLECTION).updateOne({_id:new objectId(proId)},{
                $set:{
                    name:proDetails.name,
                    Description:proDetails.Description,
                    Price:proDetails.Price,
                    Category:proDetails.Category
                }
            }).then((response)=>{
                resolve()
            })
            }catch(err){
                reject(err)
            }
        })
    }
}