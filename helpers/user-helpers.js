var db = require('../config/connection')
var collection = require('../config/collections')
const bcrypt = require('bcrypt')
var objectId = require('mongodb').ObjectId
const Razorpay = require('razorpay')

var instance = new Razorpay({
    key_id: 'rzp_test_RlbdiJt2JGmpBX',
    key_secret: 'Y3xSnIjg8m4phIs7Vgud4nff',
});

module.exports={
    doSignup:(userData)=>{
        return new Promise(async(resolve, reject)=>{
        userData.Password =await bcrypt.hash(userData.Password, 10)
        db.get().collection(collection.USER_COLLECTION).insertOne(userData).then((data)=>{
            resolve(userData)
        })
        })
    },

    doLogin:(userData)=>{
        return new Promise(async(resolve, reject)=>{
            let loginstatus = false
            let response = {}
            let user = await db.get().collection(collection.USER_COLLECTION).findOne({Email:userData.Email})
            if(user){
                bcrypt.compare(userData.Password, user.Password).then((status)=>{
                    if(status){
                        console.log("login sucess")
                        response.user = user
                        response.status = true
                        resolve(response)
                    }
                    else{
                        console.log("login failed")
                        resolve({status:false})
                    }
                })
            }else{
                console.log("login failed")
                resolve({status:false})
            }
        })
    },
    addToCart:(proId, userId)=>{
        let proObj={
            item:new objectId(proId),
            quantity:1
        }
        return new Promise(async(resolve, reject)=>{
            try{
                let userCart = await db.get().collection(collection.CART_COLLECTION).findOne({user: new objectId(userId)})
                if(userCart){
                    let proExist=userCart.products.findIndex(product=> product.item.toString() === proId)
                    console.log(proExist)
                    if(proExist !== -1){
                        await db.get().collection(collection.CART_COLLECTION)
                            .updateOne(
                                {
                                    user: new objectId(userId),
                                    'products.item': new objectId(proId)
                                },
                                {
                                    $inc:{'products.$.quantity':1}
                                }
                            ).then(()=>{
                                resolve()
                            })
                    } else {
                        await db.get().collection(collection.CART_COLLECTION)
                            .updateOne(
                                {user: new objectId(userId)},
                                {
                                    $push:{products:proObj}
                                }
                            )
                        resolve()
                    }
                }else{
                    let cartObj={
                        user:new objectId(userId),
                        products:[proObj]
                    }
                    await db.get().collection(collection.CART_COLLECTION).insertOne(cartObj)
                    resolve()
                }
            } catch(err) {
                reject(err)
            }
        })
    },
    getCartProducts:(userId)=>{
        return new Promise(async(resolve, reject)=>{
            let cartItems=await db.get().collection(collection.CART_COLLECTION).aggregate([
                {
                    $match:{user: new objectId(userId)}
                },
                {
                    $unwind:'$products'
                },
                {
                    $project:{
                        cartId:'$_id',
                        item:'$products.item',
                        quantity:'$products.quantity'
                    }
                },
                {
                   $lookup:{
                        from:collection.PRODUCT_COLLECTION,
                        localField:'item',
                        foreignField:'_id',
                        as:'product'
                   } 
                },
                {
                    $project:{
                        cartId:1,
                        item:1,
                        quantity:1,
                        product:{$arrayElemAt:['$product',0]}
                    }
                }
               
            ]).toArray()
            
            resolve(cartItems)
        })
    },
    getCartCount:(userId)=>{
        return new Promise(async(resolve, reject)=>{
            try{
                let cart=await db.get().collection(collection.CART_COLLECTION).findOne({user: new objectId(userId)})
                if(!cart || !Array.isArray(cart.products)) return resolve(0)
                // sum quantities of all products
                const count = cart.products.reduce((sum, p) => sum + (parseInt(p.quantity) || 0), 0)
                resolve(count)
            }
            catch(err){
                reject(err)
            }
        })
    },
    changeProductQuantity:(details)=>{
        details.count = parseInt(details.count)
        details.quantity = parseInt(details.quantity)

        return new Promise((resolve, reject)=>{
            // If decrementing from 1 to 0, remove the product from the cart
            if(details.count === -1 && details.quantity === 1){
                db.get().collection(collection.CART_COLLECTION)
                    .updateOne(
                        {_id: new objectId(details.cart)},
                        {
                            $pull: { products: { item: new objectId(details.product) } }
                        }
                    ).then((response)=>{
                        resolve({removeProduct:true})
                    }).catch(err=>reject(err))
            } else {
                db.get().collection(collection.CART_COLLECTION)
                    .updateOne(
                        { _id: new objectId(details.cart), 'products.item': new objectId(details.product) },
                        { $inc: { 'products.$.quantity': details.count } }
                    ).then((response)=>{
                        resolve(true)
                    }).catch(err=>reject(err))
            }
        })
    }
    ,
    removeFromCart:(userId, productId)=>{
        return new Promise(async(resolve, reject)=>{
            try{
                await db.get().collection(collection.CART_COLLECTION)
                    .updateOne(
                        { user: new objectId(userId) },
                        { $pull: { products: { item: new objectId(productId) } } }
                    )
                resolve({removed:true})
            }catch(err){
                reject(err)
            }
        })
    },

    getTotalAmount: (userId)=>{
        return new Promise(async(resolve, reject)=>{
            let total=await db.get().collection(collection.CART_COLLECTION).aggregate([
                {
                    $match:{user: new objectId(userId)}
                },
                {
                    $unwind:'$products'
                },
                {
                    $project:{
                        cartId:'$_id',
                        item:'$products.item',
                        quantity:'$products.quantity'
                    }
                },
                {
                   $lookup:{
                        from:collection.PRODUCT_COLLECTION,
                        localField:'item',
                        foreignField:'_id',
                        as:'product'
                   } 
                },
                {
                    $project:{
                        cartId:1,
                        item:1,
                        quantity:1,
                        product:{$arrayElemAt:['$product',0]}
                    }
                },
                // Convert quantity and product.Price to numeric types before multiplying
                {
                    $project: {
                        lineTotal: {
                            $multiply: [
                                { $convert: { input: '$quantity', to: 'double', onError: 0, onNull: 0 } },
                                { $convert: { input: { $ifNull: ['$product.Price', 0] }, to: 'double', onError: 0, onNull: 0 } }
                            ]
                        }
                    }
                },
                // Sum all line totals to a single total value
                {
                    $group: {
                        _id: null,
                        total: { $sum: '$lineTotal' }
                    }
                },
                {
                    $project: { _id:0, total:1 }
                }
               
               ]).toArray()

            if(Array.isArray(total) && total.length>0){
                resolve(total[0].total)
            } else {
                resolve(0)
            }
        })
    },
    placeOrder:(order, products, total)=>{
        return new Promise((resolve, reject)=>{
            console.log(order, products, total)
            let status=order['payment-method']==='COD'?'placed':'pending'
            let orderObj={
                deliveryDetails:{
                    mobile:order.mobile,
                    address:order.address,
                    pincode:order.pincode
                },
                userId: new objectId(order.userId),
                paymentMethod:order['payment-method'],
                products:products,
                totalAmount:total,
                status:status,
                date:new Date()
            }

            db.get().collection(collection.ORDER_COLLECTION).insertOne(orderObj).then((response)=>{
                // remove the user's cart after order placed
                db.get().collection(collection.CART_COLLECTION).deleteOne({user: new objectId(order.userId)})
                // modern MongoDB driver returns insertedId for insertOne
                resolve(response.insertedId)
            })
        })
    },
    getCartProductList:(userId)=>{
        return new Promise(async(resolve, reject)=>{
            try{
                let cart=await db.get().collection(collection.CART_COLLECTION).findOne({user: new objectId(userId)})
                if(cart && cart.products){
                    resolve(cart.products)
                } else {
                    resolve([])
                }
            }catch(err){
                reject(err)
            }
        })
    },
    getUserOrders:(userId)=>{
        return new Promise(async(resolve, reject)=>{
           let orders=await db.get().collection(collection.ORDER_COLLECTION)
                .find({userId: new objectId(userId)}).toArray()
            resolve(orders)
        })
    },
    getOrderProducts:(orderId)=>{
        return new Promise(async(resolve, reject)=>{
             let orderItems=await db.get().collection(collection.ORDER_COLLECTION).aggregate([
                {
                    $match:{_id:new objectId(orderId)}
                },
                {
                    $unwind:'$products'
                },
                {
                    $project:{
                        item:'$products.item',
                        quantity:'$products.quantity'
                    }
                },
                {
                    $lookup:{
                        from:collection.PRODUCT_COLLECTION,
                        localField:'item',
                        foreignField:'_id',
                        as:'product'
                    }
                },
                {
                    $project:{
                        item:1,quantity:1,product:{$arrayElemAt:['$product',0]}
                    }
                }
            ]).toArray()
            resolve(orderItems)
        })
    },
    generateRazorpay:(orderId, total)=>{
        return new Promise((resolve, reject)=>{
            try{
                // Parse and validate total (expected in rupees)
                const totalNum = Number(total)
                if(!Number.isFinite(totalNum) || totalNum <= 0){
                    const err = new Error('Invalid total amount for Razorpay: ' + total)
                    console.error('generateRazorpay error - invalid total', total)
                    return reject(err)
                }
                // Razorpay expects amount in the smallest currency unit (paise)
                const amt = Math.round(totalNum * 100)
                // Razorpay minimum amount is 100 paise (1 INR) - enforce guard
                if(amt < 100){
                    const err = new Error('Amount too small for Razorpay: ' + amt + ' paise')
                    console.error('generateRazorpay error - amount below minimum', amt)
                    return reject(err)
                }
                var options={
                    amount: amt,
                    currency: "INR",
                    receipt: ""+orderId
                };
                console.log('generateRazorpay options', options)
                instance.orders.create(options, function(err, order){
                    if(err){
                        console.error('Razorpay create error:', err)
                        return reject(err)
                    }
                    console.log('Razorpay order created:', order)
                    resolve(order)
                })
            }catch(e){
                console.error('generateRazorpay error', e)
                reject(e)
            }
        })
    },
    verifyPayment:(details)=>{
        return new Promise((resolve, reject)=>{
            const crypto=require('crypto');
            let hmac = crypto.createHmac('sha256', 'Y3xSnIjg8m4phIs7Vgud4nff')

            hmac.update(details['payment[razorpay_order_id]']+'|'+details['payment[razorpay_payment_id]'])
            hmac=hmac.digest('hex')
            if(hmac==details['payment[razorpay_signature]']){
                resolve()
            }else{
                reject()
            }
        })
    },
    changePaymentStatus:(orderId)=>{
        return new Promise((resolve, reject)=>{
            db.get().collection(collection.ORDER_COLLECTION).updateOne({_id:new objectId(orderId)},
            {
                $set:{
                    status:'placed'
                }
            }
          ).then(()=>{
                resolve()
          })
        })
    }
}