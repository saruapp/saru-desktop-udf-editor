{
  "targets": [
    {
      "target_name": "win_cng",
      "sources": ["src/win_cng.cc", "src/pkcs11.cc"],
      "defines": ["NAPI_VERSION=8", "UNICODE", "_UNICODE"],
      "conditions": [
        [
          "OS=='win'",
          {
            "msvs_settings": {
              "VCCLCompilerTool": {
                "ExceptionHandling": 1
              }
            }
          }
        ]
      ]
    }
  ]
}
