keywords: database room sqlite data save storage
Room: @Entity table, @Dao queries, @Database. Chhoti settings ke liye DataStore.
Docs: https://developer.android.com/training/data-storage/room
---
Database ka kaam main thread par nahi, suspend functions mein karein.

```
@Entity data class Note(@PrimaryKey(autoGenerate = true) val id: Int = 0, val text: String)

@Dao interface NoteDao {
    @Insert suspend fun add(note: Note)
    @Query("SELECT * FROM Note") fun all(): Flow<List<Note>>
}
```
