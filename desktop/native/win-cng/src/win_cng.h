#pragma once

#include <node_api.h>

napi_value ListPkcs11Certificates(napi_env env, napi_callback_info info);
napi_value SignPkcs11(napi_env env, napi_callback_info info);
