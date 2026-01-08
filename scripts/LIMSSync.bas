' ==============================================================================
' LIMS Sync VBA Module
' ==============================================================================
' Cara install:
' 1. Buka Excel file qa_jan-2026.xlsx
' 2. Tekan Alt+F11 untuk buka VBA Editor
' 3. Insert > Module
' 4. Copy-paste semua kode ini
' 5. Simpan sebagai .xlsm (Macro-Enabled Workbook)
' 6. Tambahkan tombol di sheet: Insert > Button > assign ke SyncToLIMS
' ==============================================================================

' --- KONFIGURASI ---
Const SUPABASE_URL As String = "https://hbdpqdqtmgvcefrlrgki.supabase.co"
Const ANON_KEY As String = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhiZHBxZHF0bWd2Y2VmcmxyZ2tpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjUyNTUyMDUsImV4cCI6MjA4MDYxNTIwNX0.rSvGbSZz77H4tNU9NZZ5IUe1ecHhYpGgProRj6w6R9E"
Const SERVICE_EMAIL As String = "superadmin@qc.st"
Const SERVICE_PASSWORD As String = "Superadmin123#!"
Const SHEET_NAME As String = "qa_jan-2026"
Const CHUNK_SIZE As Integer = 500

' ==============================================================================
' MAIN FUNCTION - Sync saja (tanpa refresh)
' ==============================================================================
Public Sub SyncToLIMS()
    On Error GoTo ErrorHandler
    
    Dim accessToken As String
    Dim rowCount As Long
    Dim uploadedCount As Long
    
    ' Konfirmasi user
    If MsgBox("Sync data ke LIMS Supabase?" & vbNewLine & vbNewLine & _
              "(Data akan diupload tanpa refresh Power Query)", _
              vbYesNo + vbQuestion, "LIMS Sync") = vbNo Then
        Exit Sub
    End If
    
    Application.ScreenUpdating = False
    Application.StatusBar = "Authenticating..."
    
    ' Step 1: Login dan dapatkan access token
    accessToken = GetAccessToken()
    If accessToken = "" Then
        MsgBox "Login gagal! Cek email/password.", vbCritical, "Error"
        GoTo Cleanup
    End If
    
    ' Step 2: Baca data dari sheet
    Application.StatusBar = "Reading data..."
    Dim jsonData As String
    rowCount = ReadSheetData(jsonData)
    
    If rowCount = 0 Then
        MsgBox "Tidak ada data valid untuk di-upload.", vbExclamation, "Warning"
        GoTo Cleanup
    End If
    
    ' Step 3: Upload ke Supabase
    Application.StatusBar = "Uploading " & rowCount & " rows..."
    uploadedCount = UploadToSupabase(jsonData, accessToken)
    
    ' Done!
    MsgBox "Sync selesai!" & vbNewLine & _
           "Total rows: " & rowCount & vbNewLine & _
           "Uploaded: " & uploadedCount, vbInformation, "Success"
    
Cleanup:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub
    
ErrorHandler:
    MsgBox "Error: " & Err.Description, vbCritical, "Error"
    Resume Cleanup
End Sub

' ==============================================================================
' REFRESH + SYNC - Refresh Power Query lalu Sync
' ==============================================================================
Public Sub RefreshAndSync()
    On Error GoTo ErrorHandler
    
    ' Konfirmasi user
    If MsgBox("Refresh Power Query dan Sync ke LIMS?" & vbNewLine & vbNewLine & _
              "1. Refresh semua koneksi Power Query" & vbNewLine & _
              "2. Upload data ke Supabase", _
              vbYesNo + vbQuestion, "LIMS Refresh & Sync") = vbNo Then
        Exit Sub
    End If
    
    ' Step 1: Refresh Power Query
    Application.ScreenUpdating = False
    Application.StatusBar = "Refreshing Power Query..."
    
    Dim refreshSuccess As Boolean
    refreshSuccess = RefreshPowerQuery()
    
    If Not refreshSuccess Then
        If MsgBox("Refresh gagal atau dibatalkan." & vbNewLine & _
                  "Lanjutkan upload data yang ada?", _
                  vbYesNo + vbQuestion, "Warning") = vbNo Then
            GoTo Cleanup
        End If
    End If
    
    ' Step 2: Simpan workbook setelah refresh
    Application.StatusBar = "Saving workbook..."
    ThisWorkbook.Save
    
    ' Step 3: Lanjut ke sync
    Application.StatusBar = "Authenticating..."
    Dim accessToken As String
    accessToken = GetAccessToken()
    If accessToken = "" Then
        MsgBox "Login gagal! Cek email/password.", vbCritical, "Error"
        GoTo Cleanup
    End If
    
    Application.StatusBar = "Reading data..."
    Dim jsonData As String
    Dim rowCount As Long
    rowCount = ReadSheetData(jsonData)
    
    If rowCount = 0 Then
        MsgBox "Tidak ada data valid untuk di-upload.", vbExclamation, "Warning"
        GoTo Cleanup
    End If
    
    Application.StatusBar = "Uploading " & rowCount & " rows..."
    Dim uploadedCount As Long
    uploadedCount = UploadToSupabase(jsonData, accessToken)
    
    MsgBox "Refresh & Sync selesai!" & vbNewLine & _
           "Total rows: " & rowCount & vbNewLine & _
           "Uploaded: " & uploadedCount, vbInformation, "Success"
    
Cleanup:
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub
    
ErrorHandler:
    MsgBox "Error: " & Err.Description, vbCritical, "Error"
    Resume Cleanup
End Sub

' ==============================================================================
' REFRESH POWER QUERY
' ==============================================================================
Public Function RefreshPowerQuery() As Boolean
    On Error GoTo ErrorHandler
    
    Dim conn As WorkbookConnection
    Dim refreshed As Integer
    refreshed = 0
    
    ' Refresh semua connections (Power Query)
    For Each conn In ThisWorkbook.Connections
        Application.StatusBar = "Refreshing: " & conn.Name & "..."
        conn.Refresh
        refreshed = refreshed + 1
    Next conn
    
    ' Jika tidak ada connections, coba RefreshAll
    If refreshed = 0 Then
        Application.StatusBar = "Refreshing all queries..."
        ThisWorkbook.RefreshAll
    End If
    
    ' Tunggu refresh selesai (polling sampai background queries done)
    Application.StatusBar = "Waiting for refresh to complete..."
    Dim waitTime As Integer
    waitTime = 0
    Do While Application.CalculationState <> xlDone Or waitTime < 5
        DoEvents
        Application.Wait Now + TimeValue("00:00:01")
        waitTime = waitTime + 1
        If waitTime > 60 Then Exit Do ' Max 60 detik
    Loop
    
    RefreshPowerQuery = True
    Exit Function
    
ErrorHandler:
    RefreshPowerQuery = False
End Function

' ==============================================================================
' REFRESH ONLY - Refresh Power Query saja
' ==============================================================================
Public Sub RefreshOnly()
    On Error GoTo ErrorHandler
    
    If MsgBox("Refresh semua Power Query connections?", _
              vbYesNo + vbQuestion, "Refresh Power Query") = vbNo Then
        Exit Sub
    End If
    
    Application.ScreenUpdating = False
    Application.StatusBar = "Refreshing..."
    
    Dim success As Boolean
    success = RefreshPowerQuery()
    
    If success Then
        ThisWorkbook.Save
        MsgBox "Refresh selesai!", vbInformation, "Success"
    Else
        MsgBox "Refresh gagal!", vbExclamation, "Error"
    End If
    
    Application.StatusBar = False
    Application.ScreenUpdating = True
    Exit Sub
    
ErrorHandler:
    MsgBox "Error: " & Err.Description, vbCritical, "Error"
    Application.StatusBar = False
    Application.ScreenUpdating = True
End Sub

' ==============================================================================
' AUTHENTICATION
' ==============================================================================
Private Function GetAccessToken() As String
    On Error GoTo ErrorHandler
    
    Dim http As Object
    Set http = CreateObject("MSXML2.XMLHTTP")
    
    Dim url As String
    url = SUPABASE_URL & "/auth/v1/token?grant_type=password"
    
    Dim body As String
    body = "{""email"":""" & SERVICE_EMAIL & """,""password"":""" & SERVICE_PASSWORD & """}"
    
    http.Open "POST", url, False
    http.setRequestHeader "Content-Type", "application/json"
    http.setRequestHeader "apikey", ANON_KEY
    http.send body
    
    If http.Status = 200 Then
        ' Parse access_token dari response
        Dim response As String
        response = http.responseText
        
        ' Simple JSON parsing (cari access_token)
        Dim startPos As Long, endPos As Long
        startPos = InStr(response, """access_token"":""") + 16
        endPos = InStr(startPos, response, """")
        
        If startPos > 16 And endPos > startPos Then
            GetAccessToken = Mid(response, startPos, endPos - startPos)
        End If
    End If
    
    Set http = Nothing
    Exit Function
    
ErrorHandler:
    GetAccessToken = ""
End Function

' ==============================================================================
' READ DATA FROM SHEET
' ==============================================================================
Private Function ReadSheetData(ByRef jsonOutput As String) As Long
    On Error GoTo ErrorHandler
    
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Sheets(SHEET_NAME)
    
    Dim lastRow As Long
    lastRow = ws.Cells(ws.Rows.Count, "A").End(xlUp).Row
    
    If lastRow < 2 Then
        ReadSheetData = 0
        Exit Function
    End If
    
    ' Build JSON array
    Dim jsonRows As String
    jsonRows = "["
    
    Dim i As Long
    Dim validCount As Long
    validCount = 0
    
    ' Asumsi kolom: A=Date, B=day, C=Unit, D=Parameter Uji, E=Value
    For i = 2 To lastRow
        Dim dateVal As Variant
        Dim dayVal As Variant
        Dim unitVal As String
        Dim paramVal As String
        Dim valueVal As Variant
        
        dateVal = ws.Cells(i, 1).Value
        dayVal = ws.Cells(i, 2).Value
        unitVal = Trim(CStr(ws.Cells(i, 3).Value))
        paramVal = Trim(CStr(ws.Cells(i, 4).Value))
        valueVal = ws.Cells(i, 5).Value
        
        ' Validate required fields
        If IsDate(dateVal) And unitVal <> "" And paramVal <> "" Then
            If validCount > 0 Then jsonRows = jsonRows & ","
            
            jsonRows = jsonRows & "{" & _
                """date"":""" & Format(dateVal, "yyyy-mm-dd") & """," & _
                """day"":" & IIf(IsEmpty(dayVal), "null", CStr(CInt(dayVal))) & "," & _
                """unit"":""" & EscapeJson(unitVal) & """," & _
                """parameter_uji"":""" & EscapeJson(paramVal) & """," & _
                """value"":" & IIf(IsEmpty(valueVal) Or Not IsNumeric(valueVal), "null", CStr(valueVal)) & _
                "}"
            
            validCount = validCount + 1
        End If
    Next i
    
    jsonRows = jsonRows & "]"
    jsonOutput = jsonRows
    ReadSheetData = validCount
    Exit Function
    
ErrorHandler:
    ReadSheetData = 0
End Function

' ==============================================================================
' UPLOAD TO SUPABASE
' ==============================================================================
Private Function UploadToSupabase(jsonData As String, accessToken As String) As Long
    On Error GoTo ErrorHandler
    
    Dim http As Object
    Set http = CreateObject("MSXML2.XMLHTTP")
    
    Dim url As String
    url = SUPABASE_URL & "/functions/v1/import-labhar"
    
    Dim body As String
    body = "{""rows"":" & jsonData & "}"
    
    http.Open "POST", url, False
    http.setRequestHeader "Content-Type", "application/json"
    http.setRequestHeader "apikey", ANON_KEY
    http.setRequestHeader "Authorization", "Bearer " & accessToken
    http.send body
    
    If http.Status = 200 Then
        ' Parse inserted_or_updated dari response
        Dim response As String
        response = http.responseText
        
        Dim startPos As Long, endPos As Long
        startPos = InStr(response, """inserted_or_updated"":") + 21
        endPos = InStr(startPos, response, ",")
        If endPos = 0 Then endPos = InStr(startPos, response, "}")
        
        If startPos > 21 And endPos > startPos Then
            UploadToSupabase = CLng(Mid(response, startPos, endPos - startPos))
        End If
    Else
        Debug.Print "Upload failed: " & http.Status & " - " & http.responseText
        UploadToSupabase = 0
    End If
    
    Set http = Nothing
    Exit Function
    
ErrorHandler:
    UploadToSupabase = 0
End Function

' ==============================================================================
' HELPER: Escape JSON string
' ==============================================================================
Private Function EscapeJson(s As String) As String
    Dim result As String
    result = Replace(s, "\", "\\")
    result = Replace(result, """", "\""")
    result = Replace(result, vbCr, "\r")
    result = Replace(result, vbLf, "\n")
    result = Replace(result, vbTab, "\t")
    EscapeJson = result
End Function

' ==============================================================================
' OPTIONAL: Auto-sync saat file disimpan
' ==============================================================================
' Uncomment kode di bawah jika ingin auto-sync setiap kali file disimpan
' Letakkan di ThisWorkbook module, bukan di Module biasa

'Private Sub Workbook_BeforeSave(ByVal SaveAsUI As Boolean, Cancel As Boolean)
'    If MsgBox("Sync data ke LIMS sebelum menyimpan?", vbYesNo + vbQuestion) = vbYes Then
'        SyncToLIMS
'    End If
'End Sub
