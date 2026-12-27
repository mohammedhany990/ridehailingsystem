package com.ridehailing.contract;

import java.util.List;

public class ApiResponse<T> {

    private final boolean success;
    private final String code;
    private final String message;
    private final T data;
    private final List<ApiError> errors;

    private ApiResponse(boolean success, String code, String message, T data, List<ApiError> errors) {
        this.success = success;
        this.code = code;
        this.message = message;
        this.data = data;
        this.errors = errors == null ? List.of() : List.copyOf(errors);
    }

    public static <T> ApiResponse<T> success(ApiCode code, String message, T data) {
        return new ApiResponse<>(true, code.value(), message, data, List.of());
    }

    public static <T> ApiResponse<T> failure(String message) {
        return new ApiResponse<>(false, null, message, null, List.of());
    }

    public static <T> ApiResponse<T> failure(ApiCode code, String message) {
        return new ApiResponse<>(false, code.value(), message, null, List.of(new ApiError(code.value(), message, null)));
    }

    public static <T> ApiResponse<T> failure(ApiCode code, String message, List<ApiError> errors) {
        return new ApiResponse<>(false, code.value(), message, null, errors);
    }

    public boolean isSuccess() {
        return success;
    }

    public String getCode() {
        return code;
    }

    public String getMessage() {
        return message;
    }

    public T getData() {
        return data;
    }

    public List<ApiError> getErrors() {
        return errors;
    }
}
