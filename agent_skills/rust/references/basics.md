Variables default mein immutable hain; badalne ke liye let mut.

```
fn total(numbers: &[i32]) -> i32 {
    numbers.iter().sum()
}

fn main() {
    let numbers = vec![1, 2, 3];
    println!("Total: {}", total(&numbers));
}
```
