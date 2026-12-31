keywords: paging paging3 pagination infinite scroll lazylist
Paging 3: Badi lists ko pages mein load karne ke liye PagingSource + Pager(PagingConfig) + collectAsLazyPagingItems() use karein.
Docs: https://developer.android.com/topic/libraries/architecture/paging/v3-overview
---
ViewModel mein `Pager(PagingConfig(pageSize = 20)) { ItemPagingSource(api) }.flow.cachedIn(viewModelScope)` rakhein.
