public class Main {
    static int total(int[] numbers) {
        int sum = 0;
        for (int n : numbers) sum += n;
        return sum;
    }

    public static void main(String[] args) {
        System.out.println("Total: " + total(new int[]{1, 2, 3}));
    }
}
