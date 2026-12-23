for (const b of document.querySelectorAll('.copy')) b.addEventListener('click', async () => {
  const code = b.previousElementSibling
  try {
    await navigator.clipboard.writeText(code.textContent)
    b.textContent = '복사됨'
    document.querySelector('#status').textContent = '복사됨'
    setTimeout(() => { b.textContent = '복사' }, 2000)
  } catch { getSelection().selectAllChildren(code) }   // 복사 권한이 없으면 글을 선택해 둠
})
