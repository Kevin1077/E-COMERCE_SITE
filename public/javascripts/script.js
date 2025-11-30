function showToast(message, type) {
    const messageEl = document.createElement('div')
    messageEl.textContent = message
    messageEl.style.cssText = 'position: fixed; top: 20px; right: 20px; padding: 12px 16px; color: #fff; border-radius: 4px; z-index: 1000;'
    if (type === 'success') {
        messageEl.style.backgroundColor = '#4CAF50'
    } else {
        messageEl.style.backgroundColor = '#f44336'
    }
    document.body.appendChild(messageEl)
    setTimeout(() => messageEl.remove(), 2000)
}

function addToCart(proId){
    $.ajax({
        url:'/add-to-cart/'+proId,
        method:'get',
        success:(response)=>{
            if(response && response.status){
              let count=$('#cart-count').html()
              count=parseInt(count)||0
              count = count + 1
              $("#cart-count").html(count)
              showToast('Item added to cart', 'success')
            } else {
              showToast('Could not add item to cart', 'error')
            }
        },
        error: ()=>{
            showToast('Could not add item to cart', 'error')
        }
    })
}