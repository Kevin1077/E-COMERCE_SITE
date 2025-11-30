var express = require('express');
var router = express.Router();
var productHelpers = require('../helpers/product-helpers');
const userHelpers = require('../helpers/user-helpers')
const verifyLogin = (req, res, next)=>{
  // Defensive: accept either the older top-level flag (userLoggedIn) or the nested
  // `req.session.user.loggedIn` flag which some routes set. This fixes cases where
  // login set `req.session.user.loggedIn = true` but `req.session.userLoggedIn` is missing.
  if(!req || !req.session) return res.redirect('/login')
  const topLevel = req.session.userLoggedIn
  const nested = req.session.user && req.session.user.loggedIn
  if(topLevel || nested) return next()
  return res.redirect('/login')
}
/* GET home page. */
router.get('/',async function(req, res, next) {
  let user = req.session.user
  let cartCount = null
  if(req.session.user){
    cartCount=await userHelpers.getCartCount(req.session.user._id)
  }
  // don't log whole user object (may contain sensitive fields)
  productHelpers.getAllProducts().then((products)=>{
    res.render('user/view-products', {products: products, user, cartCount });
  })
});

router.get('/login',(req, res)=>{
  try{
    if(req && req.session && req.session.user && req.session.user.loggedIn){
      return res.redirect('/')
    }
    const loginErr = req && req.session ? req.session.loginErr : false
    if(req && req.session) req.session.loginErr = false
    return res.render('user/login', { loginErr })
  }catch(e){
    console.error('Error rendering login page', e)
    return res.status(500).render('user/login', { loginErr: false })
  }
})

router.get('/signup',(req,res)=>{
  res.render('user/signup')
})

router.post('/signup',(req, res)=>{
  userHelpers.doSignup(req.body).then((response)=>{
    console.log(response)
    // do not store password hash in session
    if (response && response.Password) delete response.Password

    req.session.user=response
    req.session.user.loggedIn=true
    res.redirect('/')
  })
})

router.post('/login',(req, res)=>{
  userHelpers.doLogin(req.body).then((response)=>{
    if(response.status){
      // remove password before storing user in session
      if (response.user && response.user.Password) delete response.user.Password
      req.session.user = response.user
      req.session.user.loggedIn = true
      return res.redirect('/')
    } else {
      if(req && req.session) req.session.loginErr = true
      return res.redirect('/login')
    }
  })
})
router.get('/logout',(req, res)=>{
  req.session.user=null
  req.session.userLoggedIn=false
  res.redirect('/')
})

router.get('/cart', verifyLogin, async(req, res)=>{
  try{
    let products = await userHelpers.getCartProducts(req.session.user._id)
    let total = 0
    if(Array.isArray(products) && products.length > 0){
      total = await userHelpers.getTotalAmount(req.session.user._id)
    }
    console.log(products)
    res.render('user/cart', { products, user: req.session.user, total })
  }catch(err){
    console.error('Error loading cart:', err)
    res.render('user/cart', {products:[], user:req.session.user, total:0})
  }
})

router.get('/add-to-cart/:id', verifyLogin, (req,res)=>{
      userHelpers.addToCart(req.params.id,req.session.user._id).then(()=>{
        res.json({status:true})
      }).catch(error => {
        console.error('Add to cart error:', error);
        res.status(500).json({status:false, error: 'Failed to add to cart'})
      })
})

router.post('/change-product-quantity', async (req, res, next) =>{
  try{
    console.log(req.body)
    const resp = await userHelpers.changeProductQuantity(req.body)
    const total = await userHelpers.getTotalAmount(req.session.user._id)
    // include total in response so client can update UI
    if (resp && resp.removeProduct){
      res.json({removeProduct:true, total})
    } else {
      res.json({status:true, total})
    }
  }catch(err){
    console.error('change-product-quantity error:', err)
    res.status(500).json({status:false})
  }
})

router.post('/remove-from-cart', verifyLogin, (req, res)=>{
  const userId = req.session.user._id
  const productId = req.body.product
  userHelpers.removeFromCart(userId, productId).then((response)=>{
    userHelpers.getTotalAmount(userId).then(total=>{
      res.json({status:true, total})
    }).catch(err=>{
      res.json({status:true, total:0})
    })
  }).catch(err=>{
    console.error('remove-from-cart error:', err)
    res.status(500).json({status:false})
  })
})

// Returns current cart count (sum of quantities)
router.get('/cart-count', verifyLogin, async (req, res)=>{
  try{
    const count = await userHelpers.getCartCount(req.session.user._id)
    res.json({count})
  }catch(err){
    console.error('cart-count error', err)
    res.json({count:0})
  }
})

router.get('/place-order',verifyLogin, async(req, res)=>{
  try{
    let total = await userHelpers.getTotalAmount(req.session.user._id)
    let cartCount = await userHelpers.getCartCount(req.session.user._id)
    res.render('user/place-order', { total, user:req.session.user, cartCount })
  }catch(err){
    console.error('place-order error:', err)
    res.render('user/place-order', { total:0, user:req.session.user, cartCount:0 })
  }
})

router.post('/place-order',async (req, res)=>{
  try{
    console.log('Place order request body:', req.body)
    let products = await userHelpers.getCartProductList(req.body.userId)
    let totalPrice = await userHelpers.getTotalAmount(req.body.userId)
    console.log('Products:', products, 'TotalPrice:', totalPrice)
    userHelpers.placeOrder(req.body, products, totalPrice).then((orderId)=>{
      console.log('Order created with id:', orderId)
      if(req.body['payment-method'] == 'COD'){
        console.log('Responding with COD success')
        return res.json({codSuccess:true})
      } else {
        userHelpers.generateRazorpay(orderId, totalPrice).then((response)=>{
          console.log('Razorpay order response:', response)
          return res.json(response)
        }).catch(err=>{
          console.error('generateRazorpay error', err)
          const msg = err && err.error && err.error.description ? err.error.description : (err && err.message) ? err.message : 'Razorpay generation failed'
          const code = err && err.statusCode ? err.statusCode : 400
          return res.status(code).json({error:true, message: msg})
        })
      }
    }).catch(err=>{
      console.error('placeOrder helper error', err)
      return res.status(500).json({error:true, message:'Failed to place order'})
    })
  }catch(err){
    console.error('place-order route error', err)
    res.status(500).json({error:true, message:'Server error'})
  }
})

router.get('/order-success', (req,res)=>{
  res.render('user/order-success', {user:req.session.user})
})

router.get('/orders', verifyLogin, async(req, res)=>{
  let orders=await userHelpers.getUserOrders(req.session.user._id)
  // ensure orders are plain objects (Handlebars disallows prototype property access by default)
  try{
    orders = orders.map(o => JSON.parse(JSON.stringify(o)))
  }catch(e){
    // fallback: leave as-is
  }
  res.render('user/orders',{user:req.session.user,orders})
})

router.get('/view-order-products/:id', async(req, res)=>{
  let products=await userHelpers.getOrderProducts(req.params.id)
  res.render('user/view-order-products',{user:req.session.user,products})
})

router.post('/verify-payment',(req, res)=>{
    console.log(req.body)
    userHelpers.verifyPayment(req.body).then(()=>{
      userHelpers.changePaymentStatus(req.body['order[receipt]']).then(()=>{
        res.json({status:true})
      })
    }).catch((err)=>{
      res.json({status:false,errMsg:''})
    })
})

module.exports = router;
