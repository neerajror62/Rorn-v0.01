Har statement ke baad ; aur headers #include se.

```
#include <iostream>
#include <numeric>
#include <vector>

int main() {
    std::vector<int> numbers{1, 2, 3};
    std::cout << "Total: " << std::accumulate(numbers.begin(), numbers.end(), 0) << "\n";
}
```
